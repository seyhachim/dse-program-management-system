import type { AttendanceSessionView } from "@dse-pms/shared-types";

/** Read-only projection of the already authorized daily GET response, not a new report API. */
export function AttendanceSemesterOverview({ session, loading, error }: {
  session: AttendanceSessionView | null;
  loading: boolean;
  error: boolean;
}) {
  return (
    <section aria-label="Saved semester attendance overview" className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="space-y-1 border-b border-border p-4">
        <h2 className="font-semibold text-foreground">Saved semester attendance overview</h2>
        <p className="text-sm text-muted-foreground">Course-to-date finalized counts for students in the selected register. Unsaved edits do not affect this view.</p>
        <p className="text-xs text-muted-foreground">Pending permissions and unmarked sessions are not included in these totals. Rate uses the existing PMS calculation. A complete semester roster and pending history will be available in a later reporting release.</p>
      </div>
      {loading ? <p className="p-4 text-sm text-muted-foreground">Loading saved attendance…</p>
        : error ? <p role="alert" className="p-4 text-sm text-destructive">Unable to verify saved attendance. Retry the register.</p>
        : !session?.records.length ? <p className="p-4 text-sm text-muted-foreground">Select a class with students to view saved aggregates.</p>
        : <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-muted/30 text-xs text-muted-foreground">
              <tr><th scope="col" className="p-3">Student</th><th scope="col" className="p-3">Present</th><th scope="col" className="p-3">Late</th><th scope="col" className="p-3">Absent</th><th scope="col" className="p-3">Excused</th><th scope="col" className="p-3">Rate</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {session.records.map((record) => {
                const summary = record.attendanceSummary;
                return <tr key={record.studentId}>
                  <td className="p-3"><p className="font-medium">{record.studentKhmerName || record.studentName}</p>{record.studentKhmerName ? <p>{record.studentName}</p> : null}<p className="text-xs text-muted-foreground">{record.studentNumber ?? "Pending ID"}{record.recheckEligible === false ? " · Historical" : ""}</p></td>
                  <td className="p-3 tabular-nums">{summary?.counts.Present ?? "—"}</td>
                  <td className="p-3 tabular-nums">{summary?.counts.Late ?? "—"}</td>
                  <td className="p-3 tabular-nums">{summary?.counts.Absent ?? "—"}</td>
                  <td className="p-3 tabular-nums">{summary?.counts.Excused ?? "—"}</td>
                  <td className="p-3 tabular-nums">{summary?.attendanceRate == null ? "—" : `${summary.attendanceRate}%`}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
    </section>
  );
}
