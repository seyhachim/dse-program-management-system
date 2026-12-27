import { z } from "zod";

const Text = (max: number) => z.string().trim().min(1).max(max);
const Id = z.string().min(1).max(128);
export const LearningHubQuestionSchema = z.object({
  prompt: Text(400), options: z.array(Text(200)).length(4),
  correct: z.number().int().min(0).max(3), explanation: Text(500),
  concept: Text(120),
}).strict().refine((q) => new Set(q.options.map((o) => o.toLowerCase())).size === 4, "Options must be distinct");
export const LearningHubLessonContentSchema = z.object({
  title: Text(160), preparation: Text(3000), inClass: Text(3000), task: Text(3000),
  starter: z.object({ html: z.string().max(12000), css: z.string().max(12000), js: z.string().max(12000) }).strict(),
  questions: z.array(LearningHubQuestionSchema).length(5),
}).strict();
export const PublishLearningHubLessonSchema = z.object({
  weekId: Id, expectedVersion: z.number().int().min(0),
  reviewed: z.literal(true), content: LearningHubLessonContentSchema,
}).strict();
export const SubmitLearningHubReadinessSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)).length(5),
  note: z.string().trim().max(1000).default(""),
}).strict();
export const SubmitLearningHubPracticeSchema = z.object({
  html: z.string().max(12000).refine((value) => value.trim().length > 0, "HTML is required"), css: z.string().max(12000), js: z.string().max(12000),
  reflection: Text(2000),
}).strict();
export const SubmitLearningHubFeedbackSchema = z.object({ text: Text(2000) }).strict();

export type LearningHubLessonContent = z.infer<typeof LearningHubLessonContentSchema>;
export type PublishLearningHubLessonInput = z.infer<typeof PublishLearningHubLessonSchema>;
export type SubmitLearningHubReadinessInput = z.infer<typeof SubmitLearningHubReadinessSchema>;
export type SubmitLearningHubPracticeInput = z.infer<typeof SubmitLearningHubPracticeSchema>;
export type SubmitLearningHubFeedbackInput = z.infer<typeof SubmitLearningHubFeedbackSchema>;
export type LearningHubStudentContent = Omit<LearningHubLessonContent, "questions"> & {
  questions: Array<Pick<LearningHubLessonContent["questions"][number], "prompt" | "options" | "concept">>;
};
export type LearningHubVersion = { id: string; weekId: string; version: number; title: string; publishedAt: string };
export type LearningHubReadinessReceipt = { score: number; total: 5; note: string; submittedAt: string; results: Array<{ correct: boolean; explanation: string }> };
export type LearningHubPracticeReceipt = { id: string; submittedAt: string; feedback: string | null };
export type LearningHubStudentWeek = {
  lesson: (LearningHubVersion & { content: LearningHubStudentContent }) | null;
  readiness: LearningHubReadinessReceipt | null;
  submission: LearningHubPracticeReceipt | null;
};
export type LearningHubStaffIndex = {
  weeks: Array<{ id: string; week: number; topic: string }>;
  versions: LearningHubVersion[];
};
export type LearningHubStaffRoster = {
  lesson: LearningHubVersion;
  questions: Array<{ concept: string; correctCount: number; answeredCount: number }>;
  rows: Array<{ enrollmentId: string; studentName: string; studentCode: string | null;
    readiness: { score: number; note: string; submittedAt: string } | null;
    submission: LearningHubPracticeReceipt | null }>;
};
export type LearningHubStaffSubmission = LearningHubPracticeReceipt & SubmitLearningHubPracticeInput;
