import type { OfferingView, ReconciliationSessionKey, SessionReconciliationView } from "@dse-pms/shared-types";
import { meetingDayForDate } from "./attendance-schedule";

export function reconciliationKeys(offering: OfferingView, date: string): ReconciliationSessionKey[] {
  return offering.meetings.filter((meeting) => meeting.dayOfWeek === meetingDayForDate(date))
    .map((meeting) => ({ offeringId: offering.id, meetingId: meeting.id, date }));
}

export type ReconciliationIndicator = "explained" | "attention";

export function reconciliationIndicator(views: readonly (SessionReconciliationView | undefined)[]): ReconciliationIndicator | undefined {
  // No inference from a failed read, a partially explained week, or an ambiguous register.
  if (!views.length || views.some((view) => !view?.current)) return undefined;
  if (views.every((view) => view?.evidence.register === "MISSING" && !view.evidenceChanged &&
    (view.current?.newSnapshot.state === "EXPLAINED" || view.current?.newSnapshot.state === "REVIEWED"))) return "explained";
  return "attention";
}
