import { describe, expect, test } from "bun:test";
import type { AttendanceRecordView } from "@dse-pms/shared-types";
import { filterAttendanceRegister, type AttendanceStatusFilter } from "./attendance-register-filter";
import { getAttendanceCounts, toSaveAttendanceRecords } from "./roll-call-state";

function student(id: string, status: AttendanceRecordView["status"], pending = false): AttendanceRecordView {
  return { studentId: id, studentNumber: id === "p" ? null : id, studentName: "Student " + id,
    studentKhmerName: id === "a" ? "សិស្ស" : null,
    status, permissionPending: pending, permissionPendingSince: null, note: "", checkpoints: [] };
}

const rows = [
  student("p", "Present"), student("a", "Absent"), student("l", "Late"),
  student("e", "Excused"), student("q", null, true), student("u", null),
  { ...student("old", "Absent"), recheckEligible: false },
];

describe("attendance register display filters", () => {
  test("all mutually exclusive buckets match whole-register counts including historical and missing-ID students", () => {
    const counts = getAttendanceCounts(rows);
    for (const key of Object.keys(counts) as AttendanceStatusFilter[]) {
      expect(filterAttendanceRegister(rows, key, "", false)).toHaveLength(counts[key]);
    }
    expect(filterAttendanceRegister(rows, "Absent", "", false).map((r) => r.studentId)).toEqual(["a", "old"]);
    expect(filterAttendanceRegister(rows, "PermissionPending", "", false).map((r) => r.studentId)).toEqual(["q"]);
    expect(filterAttendanceRegister(rows, "Unmarked", "", false).map((r) => r.studentId)).toEqual(["u"]);
  });

  test("combines status with case-insensitive name, Khmer name, student ID and optional recheck", () => {
    expect(filterAttendanceRegister(rows, "Absent", "  STUDENT A ", false)).toEqual([rows[1]!]);
    expect(filterAttendanceRegister(rows, "Absent", "សិស្ស", false)).toEqual([rows[1]!]);
    expect(filterAttendanceRegister(rows, "Late", "l", false)).toEqual([rows[2]!]);
    expect(filterAttendanceRegister(rows, "Present", "សិស្ស", false)).toEqual([]);
    const checked = { ...rows[1]!, checkpoints: [{ checkNumber: 1 as const, status: "Absent" as const, permissionPending: false, checkedAt: "2026-12-28T00:00:00Z", checkedById: null, note: "" }] };
    expect(filterAttendanceRegister([...rows, checked], "Absent", "", true)).toEqual([checked]);
  });

  test("filtering never changes records, whole-register counts or save payload", () => {
    const original = structuredClone(rows);
    const payload = toSaveAttendanceRecords(rows);
    filterAttendanceRegister(rows, "Absent", "", false);
    filterAttendanceRegister(rows, "PermissionPending", "q", false);
    expect(rows).toEqual(original);
    expect(toSaveAttendanceRecords(rows)).toEqual(payload);
  });

  test("matches live TSA-sized synthetic register and handles zero-status filters", () => {
    const register = [
      ...Array.from({ length: 17 }, (_, i) => student("present-" + i, "Present")),
      ...Array.from({ length: 22 }, (_, i) => student("absent-" + i, "Absent")),
      ...Array.from({ length: 4 }, (_, i) => student("pending-" + i, null, true)),
    ];
    expect(filterAttendanceRegister(register, "Total", "", false)).toHaveLength(43);
    expect(filterAttendanceRegister(register, "Absent", "", false)).toHaveLength(22);
    expect(filterAttendanceRegister(register, "PermissionPending", "", false)).toHaveLength(4);
    expect(filterAttendanceRegister(register, "Late", "", false)).toEqual([]);
  });
});
