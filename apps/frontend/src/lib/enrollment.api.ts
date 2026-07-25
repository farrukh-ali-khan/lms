import { api } from "@/lib/api-client";

export interface MyEnrollment {
  id: string;
  progressPercentage: number;
  status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  enrolledAt: string;
  course: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl: string | null;
    teacher: { fullName: string };
  };
}

export async function fetchMyEnrollments() {
  const { data } = await api.get("/enrollments/my-courses");
  return data.data as MyEnrollment[];
}
