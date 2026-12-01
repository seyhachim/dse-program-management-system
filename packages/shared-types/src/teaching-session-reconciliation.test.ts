import { describe, expect, test } from "bun:test";
import {
  ReconciliationSessionKeySchema, SubmitSessionReconciliationSchema, ReviewSessionReconciliationSchema,
} from "./teaching-session-reconciliation.ts";

describe("session reconciliation contracts", () => {
  const body = { category: "HELD_ATTENDANCE_MISSING", reason: "  No saved roll call. ", expectedRevision: 0 };
  test("accepts and trims a bounded retrospective explanation", () => {
    expect(SubmitSessionReconciliationSchema.parse(body).reason).toBe("No saved roll call.");
  });
  test("rejects blank, long, missing revision, invalid enum and privileged payload fields", () => {
    for (const invalid of [
      { ...body, reason: " " }, { ...body, reason: "x".repeat(501) },
      { ...body, expectedRevision: undefined }, { ...body, expectedRevision: -1 },
      { ...body, category: "APPROVED" }, { ...body, actorId: "other" }, { ...body, state: "REVIEWED" },
      { ...body, deliveredMinutes: 240 },
    ]) expect(SubmitSessionReconciliationSchema.safeParse(invalid).success).toBe(false);
  });
  test("rejects official status/approval actions and invalid review data", () => {
    expect(ReviewSessionReconciliationSchema.safeParse({ action: "APPROVE_LEAVE", reason: "note", expectedRevision: 1 }).success).toBe(false);
    expect(ReviewSessionReconciliationSchema.safeParse({ action: "ACKNOWLEDGE", reason: "note", expectedRevision: 1 }).success).toBe(true);
  });
  test("accepts opaque meeting IDs but rejects impossible calendar dates", () => {
    const key = { offeringId: "00000000-0000-4000-8000-000000000001", meetingId: "legacy-meeting", date: "2020-09-08" };
    expect(ReconciliationSessionKeySchema.safeParse(key).success).toBe(true);
    expect(ReconciliationSessionKeySchema.safeParse({ ...key, date: "2020-02-30" }).success).toBe(false);
  });
});
