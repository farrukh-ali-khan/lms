import { z } from "zod";

export const enrollSchema = z.object({
  courseId: z.string().cuid(),
});

export const updateProgressSchema = z.object({
  watchedSeconds: z.coerce.number().int().min(0),
  completed: z.coerce.boolean().optional(),
});

export type EnrollInput = z.infer<typeof enrollSchema>;
export type UpdateProgressInput = z.infer<typeof updateProgressSchema>;
