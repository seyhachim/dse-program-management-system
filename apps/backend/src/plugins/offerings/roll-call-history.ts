import type { AttendanceHistoryEntry, AttendanceMotivationBadge, AttendanceStatus, AttendanceStudentSummary } from "@dse-pms/shared-types";

export interface CourseAttendanceRow {
  sessionId: string;
  sessionDate: Date;
  studentId: string | null;
  status: AttendanceStatus | null;
  permissionPending: boolean;
}

/** Read-only history. A final record wins over an active pending row; missing is never absent. */
export function buildCourseAttendanceSummaries(rows: readonly CourseAttendanceRow[], reportedNoClassDates: readonly string[] = []) {
  const sessions = new Map<string, string>();
  const observations = new Map<string, Map<string, CourseAttendanceRow>>();
  for (const row of rows) {
    sessions.set(row.sessionId, row.sessionDate.toISOString().slice(0, 10));
    if (!row.studentId) continue;
    const student = observations.get(row.studentId) ?? new Map<string, CourseAttendanceRow>();
    const previous = student.get(row.sessionId);
    if (!previous || row.status !== null) student.set(row.sessionId, row);
    observations.set(row.studentId, student);
  }
  const chronological = [...sessions].sort(([a, ad], [b, bd]) => ad.localeCompare(bd) || a.localeCompare(b));
  return (studentId: string): AttendanceStudentSummary => {
    const student = observations.get(studentId);
    const counts: Record<AttendanceStatus, number> = { Present: 0, Late: 0, Absent: 0, Excused: 0 };
    let permissionPendingCount = 0;
    const history: AttendanceHistoryEntry[] = chronological.map(([sessionId, date]) => {
      const observation = student?.get(sessionId);
      const status = observation?.status ?? null;
      const permissionPending = status === null && observation?.permissionPending === true;
      if (status) counts[status]++;
      else if (permissionPending) permissionPendingCount++;
      return { sessionId, date, status, permissionPending };
    });
    const markedSessions = counts.Present + counts.Late + counts.Absent + counts.Excused;
    const attendedSessions = counts.Present + counts.Late;
    const attendanceRate = markedSessions === 0 ? null : Math.round(attendedSessions / markedSessions * 10_000) / 100;
    // Preserve the original motivational badge semantics for API compatibility.
    const eligibleSessions = counts.Present + counts.Late + counts.Absent;
    const achievementRate = eligibleSessions === 0 ? null : Math.round(attendedSessions / eligibleSessions * 10_000) / 100;
    const badges: AttendanceMotivationBadge[] = [];
    if (eligibleSessions >= 3 && (achievementRate ?? 0) >= 90) badges.push("Great Start");
    if (eligibleSessions >= 5 && (achievementRate ?? 0) >= 90) badges.push("Reliable Learner");
    if (eligibleSessions >= 10 && achievementRate === 100) badges.push("Perfect Attendance");
    return { attendanceRate, attendedSessions, markedSessions, counts, badges, recordedSessions: history.length, permissionPendingCount, history, reportedNoClassDates: [...new Set(reportedNoClassDates)].sort() };
  };
}
