import type {
  ReconciliationEventView, ReconciliationSessionKey, ReviewSessionReconciliation, ReconciliationOverviewItem,
  SessionReconciliationMutationResult, SessionReconciliationView, SubmitSessionReconciliation,
} from "@dse-pms/shared-types";
import { api } from "./api";

function resource(key: ReconciliationSessionKey): string {
  return `/api/offerings/${encodeURIComponent(key.offeringId)}/meetings/${encodeURIComponent(key.meetingId)}/occurrences/${encodeURIComponent(key.date)}/reconciliation`;
}
export const teachingSessionReconciliationApi = {
  overview: (offeringId: string, sessions: readonly ReconciliationSessionKey[]) =>
    api.post<ReconciliationOverviewItem[]>(`/api/offerings/${encodeURIComponent(offeringId)}/reconciliation/overview`, { sessions }),
  get: (key: ReconciliationSessionKey) => api.get<SessionReconciliationView>(resource(key)),
  submit: (key: ReconciliationSessionKey, body: SubmitSessionReconciliation) =>
    api.put<SessionReconciliationMutationResult>(resource(key),body),
  review: (key: ReconciliationSessionKey, body: ReviewSessionReconciliation) =>
    api.post<SessionReconciliationMutationResult>(resource(key) + "/review",body),
  history: (key: ReconciliationSessionKey, beforeRevision?: number) =>
    api.get<ReconciliationEventView[]>(resource(key) + "/history" + (beforeRevision === undefined ? "" : `?beforeRevision=${beforeRevision}`)),
};
