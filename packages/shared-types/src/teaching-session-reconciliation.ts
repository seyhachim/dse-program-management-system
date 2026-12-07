import { z } from "zod";
import { ClassSessionStatusSchema, OfferingMeetingIdSchema, TeachingSessionOccurrenceViewSchema } from "./class-delivery.ts";

export const ReconciliationCategorySchema = z.enum([
  "HELD_ATTENDANCE_MISSING", "CANCELLED_REPORTED", "LEAVE_REPORTED",
  "RESCHEDULED_REPORTED", "HOLIDAY_REPORTED", "ALTERNATIVE_ACTIVITY_REPORTED",
  "OTHER", "UNKNOWN",
]);
export const ReconciliationStateSchema = z.enum([
  "UNRESOLVED", "EXPLAINED", "REVIEW_REQUIRED", "REVIEWED", "CHANGES_REQUESTED", "DISPUTED",
]);
export const ReconciliationReviewActionSchema = z.enum(["ACKNOWLEDGE", "REQUEST_CHANGES", "DISPUTE"]);
export const ReconciliationActionSchema = z.enum(["SUBMIT", "ACKNOWLEDGE", "REQUEST_CHANGES", "DISPUTE"]);
export const ReconciliationReasonSchema = z.string().trim().min(1).max(500);
const RevisionSchema = z.number().int().min(0).max(2147483646);

export const ReconciliationSessionKeySchema = z.object({
  offeringId: z.string().uuid(),
  meetingId: OfferingMeetingIdSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const timestamp = Date.parse(value + "T00:00:00.000Z");
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
  }, "Use a real calendar date"),
}).strict();

export const SubmitSessionReconciliationSchema = z.object({
  category: ReconciliationCategorySchema,
  reason: ReconciliationReasonSchema,
  expectedRevision: RevisionSchema,
}).strict();
export const ReviewSessionReconciliationSchema = z.object({
  action: ReconciliationReviewActionSchema,
  reason: ReconciliationReasonSchema,
  expectedRevision: RevisionSchema,
}).strict();

export const ReconciliationEvidenceSchema = z.object({
  register: z.enum(["MISSING", "SAVED", "AMBIGUOUS"]),
  officialStatus: ClassSessionStatusSchema.nullable(),
  legacyStatusPresent: z.boolean(),
  classOccurred: z.boolean().nullable(),
  deliveryRevision: z.number().int().positive().nullable(),
  approvedLeave: z.boolean(),
  // A current assignment predating the session is not proof of actual teaching.
  assignmentRecordedBeforeSession: z.boolean(),
});
export const ReconciliationSnapshotSchema = z.object({
  category: ReconciliationCategorySchema,
  reason: ReconciliationReasonSchema,
  state: ReconciliationStateSchema,
  submittedById: z.string().uuid(),
  reviewReason: ReconciliationReasonSchema.nullable(),
  evidence: ReconciliationEvidenceSchema,
});
export const ReconciliationEventViewSchema = z.object({
  id: z.string().uuid(),
  occurrenceId: z.string().uuid(),
  revision: z.number().int().positive(),
  action: ReconciliationActionSchema,
  category: ReconciliationCategorySchema,
  reason: ReconciliationReasonSchema,
  actorId: z.string().uuid(),
  previousSnapshot: ReconciliationSnapshotSchema.nullable(),
  newSnapshot: ReconciliationSnapshotSchema,
  createdAt: z.string().datetime(),
});
export const SessionReconciliationViewSchema = z.object({
  key: ReconciliationSessionKeySchema,
  occurrence: TeachingSessionOccurrenceViewSchema.nullable(),
  scheduledStartTime: z.string(),
  scheduledEndTime: z.string(),
  evidence: ReconciliationEvidenceSchema,
  current: ReconciliationEventViewSchema.nullable(),
  // Read-only original status reason, not a reconciliation event or approval.
  historicalStatusReason: z.string().nullable().optional(),
  evidenceChanged: z.boolean(),
  canSubmit: z.boolean(),
  canReview: z.boolean(),
});
export const SessionReconciliationMutationResultSchema = z.object({
  event: ReconciliationEventViewSchema,
  changed: z.boolean(),
});

export type ReconciliationCategory = z.infer<typeof ReconciliationCategorySchema>;
export type ReconciliationState = z.infer<typeof ReconciliationStateSchema>;
export type ReconciliationAction = z.infer<typeof ReconciliationActionSchema>;
export type ReconciliationSessionKey = z.infer<typeof ReconciliationSessionKeySchema>;
export type SubmitSessionReconciliation = z.infer<typeof SubmitSessionReconciliationSchema>;
export type ReviewSessionReconciliation = z.infer<typeof ReviewSessionReconciliationSchema>;
export type ReconciliationEvidence = z.infer<typeof ReconciliationEvidenceSchema>;
export type ReconciliationSnapshot = z.infer<typeof ReconciliationSnapshotSchema>;
export type ReconciliationEventView = z.infer<typeof ReconciliationEventViewSchema>;
export type SessionReconciliationView = z.infer<typeof SessionReconciliationViewSchema>;
export type SessionReconciliationMutationResult = z.infer<typeof SessionReconciliationMutationResultSchema>;

/** Read-only, bounded overview; detailed reason text is fetched on demand. */
export const ReconciliationOverviewRequestSchema = z.object({
  sessions: z.array(ReconciliationSessionKeySchema).min(1).max(32),
}).strict();
export const ReconciliationOverviewItemSchema = z.object({
  key: ReconciliationSessionKeySchema,
  indicator: z.enum(["explained", "attention"]).nullable(),
});
export type ReconciliationOverviewItem = z.infer<typeof ReconciliationOverviewItemSchema>;

export function reconciliationSessionIndicator(
  evidence: ReconciliationEvidence,
  currentState: ReconciliationState | null,
  evidenceChanged: boolean,
  historicalStatusReason: string | null | undefined,
): ReconciliationOverviewItem["indicator"] {
  if (currentState) return evidence.register === "MISSING" && !evidenceChanged &&
    (currentState === "EXPLAINED" || currentState === "REVIEWED") ? "explained" : "attention";
  if (historicalStatusReason == null) return null;
  return evidence.register === "MISSING" && !evidence.legacyStatusPresent &&
    evidence.classOccurred !== true && historicalStatusReason.trim() !== "" &&
    (evidence.officialStatus === "Holiday" || evidence.officialStatus === "Cancelled" || evidence.officialStatus === "Rescheduled")
    ? "explained" : "attention";
}
