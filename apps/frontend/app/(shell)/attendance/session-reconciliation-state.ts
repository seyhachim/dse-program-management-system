import { reconciliationSessionIndicator, type OfferingView, type ReconciliationSessionKey, type SessionReconciliationView } from "@dse-pms/shared-types";
import { meetingDayForDate } from "./attendance-schedule";

export function reconciliationKeys(offering: OfferingView, date: string): ReconciliationSessionKey[] {
  return offering.meetings.filter((meeting) => meeting.dayOfWeek === meetingDayForDate(date))
    .map((meeting) => ({ offeringId: offering.id, meetingId: meeting.id, date }));
}

export type ReconciliationIndicator = "explained" | "attention";

export function reconciliationIndicator(views: readonly (SessionReconciliationView | undefined)[]): ReconciliationIndicator | undefined {
  // Never infer a report from a failed read or a partially explained week.
  if (!views.length || views.some((view) => !view)) return undefined;
  const states = views.map((view) => view ? reconciliationSessionIndicator(view.evidence, view.current?.newSnapshot.state ?? null, view.evidenceChanged, view.historicalStatusReason) ?? undefined : undefined);
  if (states.some((state) => state === undefined)) return undefined;
  return states.every((state) => state === "explained") ? "explained" : "attention";
}
