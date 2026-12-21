import { z } from "zod";

export const Matrix2Schema = z.object({
  a: z.number().min(-4).max(4),
  b: z.number().min(-4).max(4),
  c: z.number().min(-4).max(4),
  d: z.number().min(-4).max(4),
});

export const TutorRequestSchema = z.object({
  action: z.enum(["prompt-to-matrix", "explain-current"]),
  prompt: z.string().max(600).optional(),
  matrix: Matrix2Schema,
});

export const TutorResultSchema = z.object({
  title: z.string().min(1).max(120),
  matrix: Matrix2Schema.optional(),
  intuition: z.string().min(1).max(700),
  keyTakeaway: z.string().min(1).max(260),
  mathStepsLatex: z.array(z.string().min(1).max(240)).min(1).max(4),
  realWorldConnection: z.string().min(1).max(280),
  tryThis: z.string().min(1).max(240),
  recommendedMode: z.enum(["direct", "svd"]).optional(),
});

export type TutorRequest = z.infer<typeof TutorRequestSchema>;
export type TutorResult = z.infer<typeof TutorResultSchema>;

export interface TutorApiResponse {
  result: TutorResult;
  source: "deepseek" | "demo";
  model: string;
  notice?: string;
}
