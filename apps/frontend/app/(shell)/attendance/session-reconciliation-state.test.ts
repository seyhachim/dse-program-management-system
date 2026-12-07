import { describe, expect, test } from "bun:test";
import type { OfferingView, SessionReconciliationView } from "@dse-pms/shared-types";
import { reconciliationIndicator, reconciliationKeys } from "./session-reconciliation-state";

function view(state: string, register = "MISSING", evidenceChanged = false): SessionReconciliationView {
  return { evidence: { register }, evidenceChanged, current: { newSnapshot: { state } } } as SessionReconciliationView;
}
function historical(status: string, reason: string | null = "Existing reason", evidence: Partial<SessionReconciliationView["evidence"]> = {}): SessionReconciliationView {
  return { current: null, historicalStatusReason: reason, evidenceChanged: false,
    evidence: { register: "MISSING", officialStatus: status, legacyStatusPresent: false, classOccurred: null, ...evidence } } as SessionReconciliationView;
}
describe("session reconciliation is not attendance", () => {
  test("occurrence-linked historical reasons explain missed registers without fabricated events", () => {
    for (const status of ["Holiday", "Cancelled", "Rescheduled"]) {
      expect(reconciliationIndicator([historical(status)])).toBe("explained");
    }
    expect(reconciliationIndicator([historical("Holiday"), view("REVIEWED")])).toBe("explained");
    expect(reconciliationIndicator([historical("Holiday"), undefined])).toBeUndefined();
    expect(reconciliationIndicator([historical("Holiday"), historical("Cancelled", null)])).toBeUndefined();
  });
  test("historical ambiguity, conflicts and missing reasons never become explained", () => {
    expect(reconciliationIndicator([historical("Holiday", " ")])).toBe("attention");
    expect(reconciliationIndicator([historical("Other")])).toBe("attention");
    expect(reconciliationIndicator([historical("Scheduled")])).toBe("attention");
    expect(reconciliationIndicator([historical("Holiday", "Reason", { register: "SAVED" })])).toBe("attention");
    expect(reconciliationIndicator([historical("Holiday", "Reason", { register: "AMBIGUOUS" })])).toBe("attention");
    expect(reconciliationIndicator([historical("Cancelled", "Reason", { classOccurred: true })])).toBe("attention");
    expect(reconciliationIndicator([historical("Cancelled", "Reason", { legacyStatusPresent: true })])).toBe("attention");
    expect(reconciliationIndicator([{ ...historical("Holiday"), ...view("DISPUTED") }])).toBe("attention");
  });
  test("DSS301-like single meeting resolves only the exact weekday", () => {
    const offering = { id: "dss", meetings: [{ id: "thu", dayOfWeek: "Thursday" }] } as OfferingView;
    expect(reconciliationKeys(offering, "2026-11-26")).toEqual([{ offeringId: "dss", meetingId: "thu", date: "2026-11-26" }]);
    expect(reconciliationKeys(offering, "2026-11-27")).toEqual([]);
  });
  test("AIE401-like Tuesday meeting remains distinct from any other meeting", () => {
    const offering = { id: "aie", meetings: [{ id: "tue1", dayOfWeek: "Tuesday" }, { id: "tue2", dayOfWeek: "Tuesday" }] } as OfferingView;
    expect(reconciliationKeys(offering, "2026-12-01").map((key) => key.meetingId)).toEqual(["tue1", "tue2"]);
  });
  test("all exact reports must be present; conflicts and unknown remain visible", () => {
    expect(reconciliationIndicator([view("EXPLAINED")])).toBe("explained");
    expect(reconciliationIndicator([view("REVIEWED")])).toBe("explained");
    expect(reconciliationIndicator([view("EXPLAINED"), undefined])).toBeUndefined();
    expect(reconciliationIndicator([view("REVIEW_REQUIRED")])).toBe("attention");
    expect(reconciliationIndicator([view("UNRESOLVED")])).toBe("attention");
    expect(reconciliationIndicator([view("EXPLAINED", "AMBIGUOUS")])).toBe("attention");
    expect(reconciliationIndicator([view("EXPLAINED", "MISSING", true)])).toBe("attention");
  });
});
