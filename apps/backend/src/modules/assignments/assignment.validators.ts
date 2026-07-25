import { z } from "zod";

export const createAssignmentSchema = z.object({
  courseId: z.string().cuid(),
  title: z.string().min(3).max(150),
  instructions: z.string().min(10),
  dueDate: z.coerce.date(),
  totalMarks: z.coerce.number().int().min(1),
});

export const updateAssignmentSchema = createAssignmentSchema.partial().omit({ courseId: true });

export const submitAssignmentSchema = z.object({
  text: z.string().optional(),
});

export const gradeSubmissionSchema = z.object({
  marksObtained: z.coerce.number().int().min(0),
  feedback: z.string().optional(),
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type SubmitAssignmentInput = z.infer<typeof submitAssignmentSchema>;
export type GradeSubmissionInput = z.infer<typeof gradeSubmissionSchema>;
