"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import {
  fetchCourseBySlug,
  fetchCourseProgress,
  markLessonProgress,
  fetchLessonVideoUrl,
  type Lesson,
} from "@/lib/course-detail.api";
import { fetchQuizzesForCourse } from "@/lib/quiz.api";
import { fetchAssignmentsForCourse } from "@/lib/assignment.api";
import { Topbar } from "@/components/Topbar";

export default function CoursePlayerPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useRequireAuth(["STUDENT"]);
  const queryClient = useQueryClient();
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const { data: course, isLoading } = useQuery({
    queryKey: ["course", slug],
    queryFn: () => fetchCourseBySlug(slug),
    enabled: !!user,
  });

  const { data: progress } = useQuery({
    queryKey: ["course-progress", course?.id],
    queryFn: () => fetchCourseProgress(course!.id),
    enabled: !!course,
  });

  const { data: quizzes } = useQuery({
    queryKey: ["course-quizzes", course?.id],
    queryFn: () => fetchQuizzesForCourse(course!.id),
    enabled: !!course,
  });

  const { data: assignments } = useQuery({
    queryKey: ["course-assignments", course?.id],
    queryFn: () => fetchAssignmentsForCourse(course!.id),
    enabled: !!course,
  });

  const progressMutation = useMutation({
    mutationFn: ({ lessonId, completed }: { lessonId: string; completed: boolean }) =>
      markLessonProgress(lessonId, 0, completed),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["course-progress", course?.id] });
      queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
    },
  });

  async function openLesson(lesson: Lesson) {
    setActiveLesson(lesson);
    setVideoUrl(null);
    if (lesson.videoUrl) {
      try {
        const url = await fetchLessonVideoUrl(lesson.id);
        setVideoUrl(url);
      } catch {
        setVideoUrl(null);
      }
    }
  }

  const isLessonComplete = (lessonId: string) =>
    progress?.lessonProgress.some((p) => p.lessonId === lessonId && p.completed) ?? false;

  if (!user) return null;
  if (isLoading) return <p className="p-8 text-neutral-400">Loading course...</p>;
  if (!course) return <p className="p-8 text-neutral-400">Course not found.</p>;

  return (
    <div>
      <Topbar title={course.title} backHref="/student" backLabel="My Courses" />

      <div className="grid grid-cols-1 md:grid-cols-[280px_1fr]">
        {/* Sidebar: modules + lessons */}
        <aside className="border-r border-neutral-800 p-4">
          <div className="mb-4">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
              <div
                className="h-full rounded-full bg-white"
                style={{ width: `${progress?.enrollment.progressPercentage ?? 0}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              {progress?.enrollment.progressPercentage ?? 0}% complete
            </p>
          </div>

          {course.modules.map((mod) => (
            <div key={mod.id} className="mb-4">
              <h3 className="mb-2 text-sm font-medium text-neutral-300">{mod.title}</h3>
              <div className="space-y-1">
                {mod.lessons.map((lesson) => (
                  <button
                    key={lesson.id}
                    onClick={() => openLesson(lesson)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                      activeLesson?.id === lesson.id
                        ? "bg-neutral-800 text-white"
                        : "text-neutral-400 hover:bg-neutral-900"
                    }`}
                  >
                    <span>{lesson.title}</span>
                    {isLessonComplete(lesson.id) && <span className="text-green-400">✓</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <div className="mb-4">
            <Link
              href={`/student/courses/${slug}/live-classes`}
              className="block rounded-lg px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-900"
            >
              📅 Live Classes
            </Link>
            <Link
              href={`/student/courses/${slug}/discussions`}
              className="block rounded-lg px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-900"
            >
              💬 Discussions
            </Link>
          </div>

          {quizzes && quizzes.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-sm font-medium text-neutral-300">Quizzes</h3>
              <div className="space-y-1">
                {quizzes.map((q) => (
                  <Link
                    key={q.id}
                    href={`/student/quizzes/${q.id}`}
                    className="block rounded-lg px-3 py-2 text-sm text-neutral-400 hover:bg-neutral-900"
                  >
                    {q.title}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {assignments && assignments.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-sm font-medium text-neutral-300">Assignments</h3>
              <div className="space-y-1">
                {assignments.map((a) => (
                  <Link
                    key={a.id}
                    href={`/student/assignments/${a.id}`}
                    className="block rounded-lg px-3 py-2 text-sm text-neutral-400 hover:bg-neutral-900"
                  >
                    {a.title}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Main: active lesson */}
        <main className="p-6">
          {!activeLesson && (
            <p className="text-neutral-400">Select a lesson from the sidebar to begin.</p>
          )}

          {activeLesson && (
            <div className="max-w-3xl">
              <h2 className="text-xl font-semibold">{activeLesson.title}</h2>

              {videoUrl ? (
                <video controls className="mt-4 w-full rounded-lg" src={videoUrl} />
              ) : (
                <div className="mt-4 flex aspect-video items-center justify-center rounded-lg bg-neutral-900 text-neutral-500">
                  No video attached to this lesson
                </div>
              )}

              <button
                onClick={() =>
                  progressMutation.mutate({
                    lessonId: activeLesson.id,
                    completed: !isLessonComplete(activeLesson.id),
                  })
                }
                disabled={progressMutation.isPending}
                className={`mt-6 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 ${
                  isLessonComplete(activeLesson.id)
                    ? "border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                    : "bg-white text-neutral-900 hover:bg-neutral-200"
                }`}
              >
                {isLessonComplete(activeLesson.id) ? "Mark as incomplete" : "Mark as complete"}
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
