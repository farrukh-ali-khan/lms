import { prisma } from "../../config/prisma";
import { Role } from "@prisma/client";
import { AppError, ForbiddenError, NotFoundError } from "../../utils/AppError";
import { assertCourseOwnership } from "../courses/course.service";
import { assertEnrolled } from "../enrollment/enrollment.service";
import type { CreateQuizInput, QuestionInput, SubmitAttemptInput } from "./quiz.validators";

export async function listQuizzesForCourse(courseId: string, role: string) {
  return prisma.quiz.findMany({
    where: { courseId, ...(role === "STUDENT" && { isPublished: true }) },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      totalMarks: true,
      passingMarks: true,
      timeLimitMinutes: true,
      isPublished: true,
    },
  });
}

// ---------------- Builder (Teacher/Admin) ----------------

export async function createQuiz(input: CreateQuizInput, userId: string, role: Role) {
  await assertCourseOwnership(input.courseId, userId, role);

  if (input.passingMarks > input.totalMarks) {
    throw new AppError("Passing marks cannot exceed total marks", 400);
  }

  return prisma.quiz.create({ data: input });
}

async function assertQuizOwnership(quizId: string, userId: string, role: Role) {
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
  if (!quiz) throw new NotFoundError("Quiz");
  await assertCourseOwnership(quiz.courseId, userId, role);
  return quiz;
}

export async function addQuestion(quizId: string, input: QuestionInput, userId: string, role: Role) {
  await assertQuizOwnership(quizId, userId, role);

  if (input.type !== "TEXT" && (!input.options || input.options.length < 2)) {
    throw new AppError("Choice questions need at least 2 options", 400);
  }
  if (input.type === "SINGLE_CHOICE") {
    const correctCount = input.options?.filter((o) => o.isCorrect).length ?? 0;
    if (correctCount !== 1) {
      throw new AppError("Single-choice questions need exactly 1 correct option", 400);
    }
  }

  const orderIndex = input.orderIndex ?? (await prisma.question.count({ where: { quizId } }));

  return prisma.question.create({
    data: {
      quizId,
      text: input.text,
      type: input.type,
      marks: input.marks,
      orderIndex,
      options: input.options
        ? { create: input.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })) }
        : undefined,
    },
    include: { options: true },
  });
}

export async function publishQuiz(quizId: string, userId: string, role: Role) {
  await assertQuizOwnership(quizId, userId, role);

  const questionCount = await prisma.question.count({ where: { quizId } });
  if (questionCount === 0) throw new AppError("Cannot publish a quiz with no questions", 400);

  return prisma.quiz.update({ where: { id: quizId }, data: { isPublished: true } });
}

// Full view with correct answers — for the owning teacher/admin only
export async function getQuizForTeacher(quizId: string, userId: string, role: Role) {
  await assertQuizOwnership(quizId, userId, role);
  return prisma.quiz.findUnique({
    where: { id: quizId },
    include: { questions: { orderBy: { orderIndex: "asc" }, include: { options: true } } },
  });
}

// ---------------- Student attempt flow ----------------

// Never exposes isCorrect — sent to students taking the quiz
export async function getQuizForStudent(quizId: string, studentId: string) {
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
  if (!quiz || !quiz.isPublished) throw new NotFoundError("Quiz");

  await assertEnrolled(studentId, quiz.courseId);

  const questions = await prisma.question.findMany({
    where: { quizId },
    orderBy: { orderIndex: "asc" },
    select: {
      id: true,
      text: true,
      type: true,
      marks: true,
      orderIndex: true,
      options: { select: { id: true, text: true } }, // isCorrect withheld
    },
  });

  return { ...quiz, questions };
}

export async function startAttempt(quizId: string, studentId: string) {
  const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
  if (!quiz || !quiz.isPublished) throw new NotFoundError("Quiz");

  await assertEnrolled(studentId, quiz.courseId);

  const inProgress = await prisma.quizAttempt.findFirst({
    where: { studentId, quizId, status: "IN_PROGRESS" },
  });
  if (inProgress) return inProgress;

  return prisma.quizAttempt.create({
    data: { studentId, quizId, status: "IN_PROGRESS" },
  });
}

export async function submitAttempt(
  attemptId: string,
  studentId: string,
  input: SubmitAttemptInput,
) {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { quiz: true },
  });
  if (!attempt) throw new NotFoundError("Attempt");
  if (attempt.studentId !== studentId) throw new ForbiddenError();
  if (attempt.status !== "IN_PROGRESS") throw new AppError("Attempt already submitted", 400);

  const questions = await prisma.question.findMany({
    where: { quizId: attempt.quizId },
    include: { options: true },
  });
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  let autoGradedMarks = 0;
  let allAutoGradable = true;

  const answerRows = input.answers.map((a) => {
    const question = questionMap.get(a.questionId);
    if (!question) throw new AppError(`Unknown question: ${a.questionId}`, 400);

    let marksObtained: number | null = null;

    if (question.type === "SINGLE_CHOICE") {
      const correctOption = question.options.find((o) => o.isCorrect);
      marksObtained = a.selectedOptionId === correctOption?.id ? question.marks : 0;
      autoGradedMarks += marksObtained;
    } else {
      // MULTIPLE_CHOICE / TEXT need manual grading (schema stores one selectedOptionId
      // per answer, so multi-select auto-grading isn't reliable — flagged for teacher review)
      allAutoGradable = false;
    }

    return {
      attemptId,
      questionId: a.questionId,
      selectedOptionId: a.selectedOptionId,
      textAnswer: a.textAnswer,
      marksObtained,
    };
  });

  await prisma.$transaction([
    prisma.answer.createMany({ data: answerRows }),
    prisma.quizAttempt.update({
      where: { id: attemptId },
      data: {
        submittedAt: new Date(),
        status: allAutoGradable ? "GRADED" : "SUBMITTED",
        marksObtained: allAutoGradable ? autoGradedMarks : null,
      },
    }),
  ]);

  return prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { answers: true },
  });
}

export async function listMyAttempts(quizId: string, studentId: string) {
  return prisma.quizAttempt.findMany({
    where: { quizId, studentId },
    orderBy: { startedAt: "desc" },
  });
}

// Teacher/Admin manually grades TEXT/MULTIPLE_CHOICE answers
export async function gradeAnswer(
  answerId: string,
  marksObtained: number,
  userId: string,
  role: Role,
) {
  const answer = await prisma.answer.findUnique({
    where: { id: answerId },
    include: { attempt: { include: { quiz: true } } },
  });
  if (!answer) throw new NotFoundError("Answer");

  await assertCourseOwnership(answer.attempt.quiz.courseId, userId, role);

  await prisma.answer.update({ where: { id: answerId }, data: { marksObtained } });

  // Recalculate attempt total once all answers are graded
  const allAnswers = await prisma.answer.findMany({ where: { attemptId: answer.attemptId } });
  const allGraded = allAnswers.every((a) => a.marksObtained !== null);

  if (allGraded) {
    const total = allAnswers.reduce((sum, a) => sum + (a.marksObtained ?? 0), 0);
    await prisma.quizAttempt.update({
      where: { id: answer.attemptId },
      data: { status: "GRADED", marksObtained: total },
    });
  }
}
