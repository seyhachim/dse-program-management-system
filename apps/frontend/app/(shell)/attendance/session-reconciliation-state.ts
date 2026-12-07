import type { OfferingView, ReconciliationSessionKey, SessionReconciliationView } from "@dse-pms/shared-types";
import { meetingDayForDate } from "./attendance-schedule";

export function reconciliationKeys(offering: OfferingView, date: string): ReconciliationSessionKey[] {
  return offering.meetings.filter((meeting) => meeting.dayOfWeek === meetingDayForDate(date))
    .map((meeting) => ({ offeringId: offering.id, meetingId: meeting.id, date }));
}

export type ReconciliationIndicator = "explained" | "attention";

export function reconciliationIndicator(views: readonly (SessionReconciliationView | undefined)[]): ReconciliationIndicator | undefined {
  // Never infer a report from a failed read or a partially explained week.
  if (!views.length || views.some((view) => !view)) return undefined;
  const states = views.map((view) => {
    if (!view) return undefined;
    const { evidence, current, historicalStatusReason } = view;
    // Current reconciliation reviews always take precedence over historical facts.
    if (current) return evidence.register === "MISSING" && !view.evidenceChanged &&
      (current.newSnapshot.state === "EXPLAINED" || current.newSnapshot.state === "REVIEWED")
      ? "explained" : "attention";
    if (historicalStatusReason == null) return undefined;
    // Only exact, non-conflicting non-delivery reasons qualify. No attendance,
    // delivery, leave approval or replacement session is inferred.
    return evidence.register === "MISSING" && !evidence.legacyStatusPresent &&
      evidence.classOccurred !== true && historicalStatusReason.trim() !== "" &&
      (evidence.officialStatus === "Holiday" || evidence.officialStatus === "Cancelled" || evidence.officialStatus === "Rescheduled")
      ? "explained" : "attention";
  });
  if (states.some((state) => state === undefined)) return undefined;
  return states.every((state) => state === "explained") ? "explained" : "attention";
}
