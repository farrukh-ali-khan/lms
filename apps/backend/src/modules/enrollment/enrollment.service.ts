import { prisma } from "../../config/prisma";
import { AppError, ForbiddenError, NotFoundError } from "../../utils/AppError";

export async function enrollInCourse(studentId: string, courseId: string) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new NotFoundError("Course");
  if (!course.isPublished) throw new AppError("Course is not published yet", 400);

  const existing = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });
  if (existing) throw new AppError("Already enrolled in this course", 409);

  // NOTE: paid courses will route through the Payment module once built;
  // for now, free courses (price 0) enroll directly.
  if (Number(course.price) > 0) {
    throw new AppError("This course requires payment — use the checkout flow", 402);
  }

  return prisma.enrollment.create({
    data: { studentId, courseId },
  });
}

export async function listMyEnrollments(studentId: string) {
  return prisma.enrollment.findMany({
    where: { studentId },
    orderBy: { enrolledAt: "desc" },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true,
          thumbnailUrl: true,
          teacher: { select: { fullName: true } },
        },
      },
    },
  });
}

export async function isEnrolled(studentId: string, courseId: string): Promise<boolean> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });
  return Boolean(enrollment && enrollment.status !== "CANCELLED");
}

export async function assertEnrolled(studentId: string, courseId: string) {
  const enrolled = await isEnrolled(studentId, courseId);
  if (!enrolled) throw new ForbiddenError("You are not enrolled in this course");
}

export async function listEnrolledStudents(courseId: string) {
  return prisma.enrollment.findMany({
    where: { courseId, status: { not: "CANCELLED" } },
    select: { student: { select: { id: true, fullName: true, email: true } } },
    orderBy: { enrolledAt: "asc" },
  });
}

// Full roster view for teacher/admin: progress, quiz attempts, assignment submissions per student
export async function getCourseRoster(courseId: string) {
  const [enrollments, totalQuizzes, totalAssignments] = await Promise.all([
    prisma.enrollment.findMany({
      where: { courseId, status: { not: "CANCELLED" } },
      include: { student: { select: { id: true, fullName: true, email: true } } },
      orderBy: { enrolledAt: "asc" },
    }),
    prisma.quiz.count({ where: { courseId, isPublished: true } }),
    prisma.assignment.count({ where: { courseId } }),
  ]);

  const roster = await Promise.all(
    enrollments.map(async (e) => {
      const [quizzesAttempted, assignmentsSubmitted, avgQuizScore] = await Promise.all([
        prisma.quizAttempt.count({
          where: { studentId: e.studentId, quiz: { courseId }, status: { in: ["SUBMITTED", "GRADED"] } },
        }),
        prisma.assignmentSubmission.count({
          where: { studentId: e.studentId, assignment: { courseId } },
        }),
        prisma.quizAttempt.aggregate({
          where: { studentId: e.studentId, quiz: { courseId }, status: "GRADED" },
          _avg: { marksObtained: true },
        }),
      ]);

      return {
        student: e.student,
        progressPercentage: e.progressPercentage,
        status: e.status,
        enrolledAt: e.enrolledAt,
        quizzesAttempted,
        totalQuizzes,
        assignmentsSubmitted,
        totalAssignments,
        avgQuizScore: avgQuizScore._avg.marksObtained,
      };
    }),
  );

  return roster;
}

export async function getStudentDetailForCourse(courseId: string, studentId: string) {
  const [student, enrollment, quizAttempts, submissions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: { id: true, fullName: true, email: true, avatarUrl: true },
    }),
    prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    }),
    prisma.quizAttempt.findMany({
      where: { studentId, quiz: { courseId } },
      include: { quiz: { select: { title: true, totalMarks: true } } },
      orderBy: { startedAt: "desc" },
    }),
    prisma.assignmentSubmission.findMany({
      where: { studentId, assignment: { courseId } },
      include: { assignment: { select: { title: true, totalMarks: true } } },
      orderBy: { submittedAt: "desc" },
    }),
  ]);

  if (!student || !enrollment) throw new NotFoundError("Student enrollment");

  return { student, enrollment, quizAttempts, submissions };
}

export async function updateLessonProgress(
  studentId: string,
  lessonId: string,
  watchedSeconds: number,
  completed?: boolean,
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { module: { select: { courseId: true } } },
  });
  if (!lesson) throw new NotFoundError("Lesson");

  await assertEnrolled(studentId, lesson.module.courseId);

  const progress = await prisma.lessonProgress.upsert({
    where: { studentId_lessonId: { studentId, lessonId } },
    create: {
      studentId,
      lessonId,
      watchedSeconds,
      completed: completed ?? false,
    },
    update: {
      watchedSeconds,
      ...(completed !== undefined && { completed }),
      lastAccessedAt: new Date(),
    },
  });

  await recalculateCourseProgress(studentId, lesson.module.courseId);
  return progress;
}

async function recalculateCourseProgress(studentId: string, courseId: string) {
  const totalLessons = await prisma.lesson.count({
    where: { module: { courseId } },
  });
  if (totalLessons === 0) return;

  const completedLessons = await prisma.lessonProgress.count({
    where: { studentId, completed: true, lesson: { module: { courseId } } },
  });

  const progressPercentage = Math.round((completedLessons / totalLessons) * 100);
  const isComplete = progressPercentage === 100;

  await prisma.enrollment.update({
    where: { studentId_courseId: { studentId, courseId } },
    data: {
      progressPercentage,
      status: isComplete ? "COMPLETED" : "ACTIVE",
      completedAt: isComplete ? new Date() : null,
    },
  });

  if (isComplete) {
    const { queueCertificateIssuance } = await import("../../jobs/certificate.queue");
    await queueCertificateIssuance(studentId, courseId);
  }
}

export async function getCourseProgress(studentId: string, courseId: string) {
  await assertEnrolled(studentId, courseId);

  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });

  const lessonProgress = await prisma.lessonProgress.findMany({
    where: { studentId, lesson: { module: { courseId } } },
  });

  return { enrollment, lessonProgress };
}
