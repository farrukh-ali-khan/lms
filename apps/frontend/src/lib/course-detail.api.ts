import { api } from "@/lib/api-client";

export interface Lesson {
  id: string;
  title: string;
  videoUrl: string | null;
  duration: number | null;
  isFreePreview: boolean;
  orderIndex: number;
}

export interface ModuleWithLessons {
  id: string;
  title: string;
  orderIndex: number;
  lessons: Lesson[];
}

export interface CourseDetail {
  id: string;
  title: string;
  slug: string;
  description: string;
  price: string;
  isPublished: boolean;
  teacher: { id: string; fullName: string };
  modules: ModuleWithLessons[];
  _count: { enrollments: number; reviews: number };
}

export async function fetchCourseBySlug(slug: string) {
  const { data } = await api.get(`/courses/${slug}`);
  return data.data as CourseDetail;
}

export interface LessonProgressRow {
  lessonId: string;
  watchedSeconds: number;
  completed: boolean;
}

export async function fetchCourseProgress(courseId: string) {
  const { data } = await api.get(`/enrollments/${courseId}/progress`);
  return data.data as { enrollment: { progressPercentage: number }; lessonProgress: LessonProgressRow[] };
}

export async function markLessonProgress(lessonId: string, watchedSeconds: number, completed: boolean) {
  const { data } = await api.patch(`/enrollments/lessons/${lessonId}/progress`, {
    watchedSeconds,
    completed,
  });
  return data.data;
}

export async function fetchLessonVideoUrl(lessonId: string) {
  const { data } = await api.get(`/courses/lessons/${lessonId}/video-url`);
  return data.data.url as string;
}
