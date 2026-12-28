import type { AttendanceRecordView } from "@dse-pms/shared-types";
import type { AttendanceCounts } from "./roll-call-state";
import { attendanceRecheckState } from "./attendance-recheck-state";

export type AttendanceStatusFilter = keyof AttendanceCounts;

/** Keep the display filter identical to the existing whole-register count precedence. */
export function attendanceRegisterStatus(record: AttendanceRecordView): Exclude<AttendanceStatusFilter, "Total"> {
  return record.status ?? (record.permissionPending ? "PermissionPending" : "Unmarked");
}

export function filterAttendanceRegister(
  records: readonly AttendanceRecordView[],
  status: AttendanceStatusFilter,
  search: string,
  needsRecheck: boolean,
): AttendanceRecordView[] {
  const query = search.trim().toLowerCase();
  return records.filter((record) => {
    if (status !== "Total" && attendanceRegisterStatus(record) !== status) return false;
    if (needsRecheck && attendanceRecheckState(record) !== "needs-recheck") return false;
    return !query ||
      record.studentName.toLowerCase().includes(query) ||
      (record.studentKhmerName ?? "").toLowerCase().includes(query) ||
      (record.studentNumber ?? "").toLowerCase().includes(query);
  });
}
