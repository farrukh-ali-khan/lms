import { z } from "zod";

export const optionSchema = z.object({
  text: z.string().min(1),
  isCorrect: z.boolean().default(false),
});

export const questionSchema = z.object({
  text: z.string().min(1),
  type: z.enum(["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TEXT"]),
  marks: z.coerce.number().int().min(1),
  orderIndex: z.coerce.number().int().min(0).optional(),
  options: z.array(optionSchema).optional(),
});

export const createQuizSchema = z.object({
  courseId: z.string().cuid(),
  moduleId: z.string().cuid().optional(),
  title: z.string().min(3).max(150),
  totalMarks: z.coerce.number().int().min(1),
  passingMarks: z.coerce.number().int().min(0),
  timeLimitMinutes: z.coerce.number().int().min(1),
});

export const updateQuizSchema = createQuizSchema.partial().omit({ courseId: true });

export const submitAnswerSchema = z.object({
  questionId: z.string().cuid(),
  selectedOptionId: z.string().cuid().optional(),
  textAnswer: z.string().optional(),
});

export const submitAttemptSchema = z.object({
  answers: z.array(submitAnswerSchema).min(1),
});

export type CreateQuizInput = z.infer<typeof createQuizSchema>;
export type QuestionInput = z.infer<typeof questionSchema>;
export type SubmitAttemptInput = z.infer<typeof submitAttemptSchema>;
