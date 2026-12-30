import { describe, expect, test } from "bun:test";
import { buildCourseAttendanceSummaries, type CourseAttendanceRow } from "./roll-call-history.ts";

function row(sessionId: string, day: number, status: CourseAttendanceRow["status"], permissionPending = false, studentId: string | null = "student"): CourseAttendanceRow {
  return { sessionId, sessionDate: new Date(Date.UTC(2026, 8, day)), studentId, status, permissionPending };
}
describe("saved Roll Call history", () => {
  test("preserves finalized attendance and motivational denominators; pending is separate", () => {
    const rows = [row("9", 29, null, true), row("1", 1, "Present"), row("2", 2, "Present"), row("3", 3, "Present"), row("4", 4, "Present"), row("5", 5, "Present"), row("6", 6, "Late"), row("7", 7, "Excused"), row("8", 8, "Excused")];
    const result = buildCourseAttendanceSummaries(rows)("student");
    expect(result.attendanceRate).toBe(75);
    expect(result.counts).toEqual({ Present: 5, Late: 1, Absent: 0, Excused: 2 });
    expect(result.badges).toEqual(["Great Start", "Reliable Learner"]);
    expect(result.permissionPendingCount).toBe(1);
    expect(result.recordedSessions).toBe(9);
    expect(result.history?.map((entry) => entry.sessionId)).toEqual(["1","2","3","4","5","6","7","8","9"]);
  });
  test("final record wins over pending; no missing mark turns into an absent result", () => {
    const lookup = buildCourseAttendanceSummaries([row("1", 1, null, true), row("1", 1, "Absent"), row("2", 2, null, false, null), row("3", 3, "Present", false, "other")], ["2026-09-04"]);
    expect(lookup("student").permissionPendingCount).toBe(0);
    expect(lookup("student").counts.Absent).toBe(1);
    expect(lookup("student").history?.map((entry) => entry.status)).toEqual(["Absent", null, null]);
    expect(lookup("other").attendanceRate).toBe(100);
    expect(lookup("unseen").attendanceRate).toBeNull();
    expect(lookup("unseen").history?.length).toBe(3);
    expect(lookup("student").reportedNoClassDates).toEqual(["2026-09-04"]);
  });
  test("without finalized observations rate is null, not zero", () => {
    expect(buildCourseAttendanceSummaries([row("1", 1, null, true)])("student").attendanceRate).toBeNull();
    expect(buildCourseAttendanceSummaries([])("student").recordedSessions).toBe(0);
  });
});
