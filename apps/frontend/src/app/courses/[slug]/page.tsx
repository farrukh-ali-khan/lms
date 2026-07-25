"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { fetchCourseBySlug } from "@/lib/course-detail.api";
import { fetchMyEnrollments } from "@/lib/enrollment.api";
import { api } from "@/lib/api-client";
import { Topbar } from "@/components/Topbar";

export default function CoursePreviewPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const [couponCode, setCouponCode] = useState("");

  const { data: course, isLoading } = useQuery({
    queryKey: ["course", slug],
    queryFn: () => fetchCourseBySlug(slug),
  });

  const { data: myEnrollments } = useQuery({
    queryKey: ["my-enrollments"],
    queryFn: fetchMyEnrollments,
    enabled: !!user && user.role === "STUDENT",
  });

  const alreadyEnrolled = myEnrollments?.some((e) => e.course.slug === slug);

  const enrollMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post("/enrollments", { courseId: course!.id });
      return data;
    },
    onSuccess: () => router.push(`/student/courses/${slug}`),
    onError: (err: any) => alert(err?.response?.data?.message ?? "Enrollment failed"),
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post("/payments/checkout", {
        courseId: course!.id,
        couponCode: couponCode || undefined,
      });
      return data.data;
    },
    onSuccess: (result) => {
      if (result.free) {
        router.push(`/student/courses/${slug}`);
      } else {
        window.location.href = result.checkoutUrl;
      }
    },
    onError: (err: any) => alert(err?.response?.data?.message ?? "Checkout failed"),
  });

  if (isLoading) return <p className="p-8 text-neutral-400">Loading...</p>;
  if (!course) return <p className="p-8 text-neutral-400">Course not found.</p>;

  const totalLessons = course.modules.reduce((sum, m) => sum + m.lessons.length, 0);
  const price = course.price;
  const isFree = Number(price) === 0;

  return (
    <div>
      <Topbar title={course.title} backHref="/courses" backLabel="Browse courses" />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <p className="text-neutral-400">{course.description}</p>
        <p className="mt-2 text-sm text-neutral-500">
          by {course.teacher.fullName} · {course._count.enrollments} students · {totalLessons} lessons
        </p>

        <div className="mt-6 rounded-lg border border-neutral-800 bg-neutral-900 p-4">
          {!user ? (
            <p className="text-sm text-neutral-400">
              <a href="/login" className="underline">
                Log in
              </a>{" "}
              to enroll in this course.
            </p>
          ) : user.role !== "STUDENT" ? (
            <p className="text-sm text-neutral-400">Only student accounts can enroll in courses.</p>
          ) : alreadyEnrolled ? (
            <a
              href={`/student/courses/${slug}`}
              className="inline-block rounded-lg bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-200"
            >
              Continue learning →
            </a>
          ) : isFree ? (
            <button
              onClick={() => enrollMutation.mutate()}
              disabled={enrollMutation.isPending}
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-200 disabled:opacity-50"
            >
              {enrollMutation.isPending ? "Enrolling..." : "Enroll for free"}
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-lg font-semibold">${price}</p>
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="Coupon code (optional)"
                className="w-full max-w-xs rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
              />
              <button
                onClick={() => checkoutMutation.mutate()}
                disabled={checkoutMutation.isPending}
                className="block rounded-lg bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-200 disabled:opacity-50"
              >
                {checkoutMutation.isPending ? "Processing..." : `Buy for $${price}`}
              </button>
            </div>
          )}
        </div>

        <div className="mt-8 space-y-3">
          <h3 className="text-sm font-medium text-neutral-300">Curriculum</h3>
          {course.modules.map((mod) => (
            <div key={mod.id} className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
              <p className="font-medium">{mod.title}</p>
              <ul className="mt-2 space-y-1 text-sm text-neutral-400">
                {mod.lessons.map((lesson) => (
                  <li key={lesson.id}>
                    • {lesson.title} {lesson.isFreePreview && <span className="text-xs text-green-400">(preview)</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
