import type { AttendanceStudentSummary } from "@dse-pms/shared-types";

const labels = [
  ["Present", "P", "text-status-live"],
  ["Late", "L", "text-status-upcoming"],
  ["Absent", "A", "text-destructive"],
  ["Excused", "E", "text-muted-foreground"],
  ["PermissionPending", "R", "text-primary"],
] as const;

/** Saved course history, not the current unsaved register draft. Never infer absences from gaps. */
export function RollCallCourseHistory({ summary, scheduledDates, today }: {
  summary?: AttendanceStudentSummary | null;
  scheduledDates?: readonly string[];
  today?: string;
}) {
  const history = summary?.history;
  const savedDates = new Set(history?.map((entry) => entry.date));
  const reportedNoClass = new Set(summary?.reportedNoClassDates ?? []);
  const gaps = history && today && scheduledDates
    ? [...new Set(scheduledDates)].filter((date) => date < today && !savedDates.has(date) && !reportedNoClass.has(date)).sort()
    : null;
  const unmarked = history?.filter((entry) => entry.status === null && !entry.permissionPending).length;
  return (
    <section aria-label="Saved course attendance" data-testid="roll-call-course-history" className="mt-3 w-full max-w-2xl rounded-lg border border-border bg-muted/25 p-3 text-left">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div><p className="text-xs text-muted-foreground">Attendance this course · saved</p><p className="mt-1 text-xl font-semibold tabular-nums">{summary?.attendanceRate == null ? "—" : `${summary.attendanceRate}%`}</p></div>
        {summary ? <p className="text-xs text-muted-foreground">{summary.attendedSessions}/{summary.markedSessions} finalized · {summary.recordedSessions ?? "—"} registers</p> : null}
      </div>
      {!summary ? <p className="mt-2 text-xs text-muted-foreground">Saved history unavailable.</p> : <>
        <dl className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {labels.map(([status, , color]) => <div key={status} className="rounded-md border border-border px-2 py-1"><dt className="text-[11px] text-muted-foreground">{status === "PermissionPending" ? "Pending" : status}</dt><dd className={`font-semibold tabular-nums ${color}`}>{status === "PermissionPending" ? summary.permissionPendingCount ?? "—" : summary.counts[status]}</dd></div>)}
        </dl>
        {history ? <>
          {unmarked ? <p className="mt-1 text-xs text-muted-foreground">{unmarked} register{unmarked === 1 ? "" : "s"} without a saved mark (not absent).</p> : null}
          <details className="mt-2" open>
            <summary className="cursor-pointer text-xs font-medium">Chronological saved history</summary>
            {history.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">No recorded sessions.</p> : <ul className="mt-1 flex flex-wrap gap-1.5">
              {history.map((entry) => {
                const status = entry.status ?? (entry.permissionPending ? "PermissionPending" : null);
                const label = labels.find(([value]) => value === status);
                const description = status === "PermissionPending" ? "Permission Pending" : status ?? "No saved mark";
                return <li key={entry.sessionId} className="min-w-10 rounded border border-border px-1.5 py-1 text-center" title={`${entry.date}: ${description}`}><span className={`block text-xs font-semibold ${label?.[2] ?? "text-muted-foreground"}`} aria-label={description}>{label?.[1] ?? "—"}</span><time dateTime={entry.date} className="block text-[10px] text-muted-foreground">{entry.date.slice(5)}</time></li>;
              })}
            </ul>}
            <p className="mt-1 text-[11px] text-muted-foreground">P Present · L Late · A Absent · E Excused · R Pending · — No saved mark</p>
          </details>
          {gaps === null ? <p className="mt-2 text-xs text-muted-foreground">Schedule coverage unavailable.</p> : <details className="mt-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium">{gaps.length} past scheduled date{gaps.length === 1 ? "" : "s"} without a register or recorded no-class delivery</summary>
            {gaps.length ? <p className="mt-1 break-words">{gaps.join(", ")}. Verify separately; not student absences.</p> : null}
            {summary.reportedNoClassDates?.length ? <p className="mt-1 break-words">Materialized delivery reported no class: {summary.reportedNoClassDates.join(", ")}. Existing registers are not discarded.</p> : null}
            <p className="mt-1">Future dates are excluded from gap counts; make-up registers appear in saved history.</p>
          </details>}
        </> : <p className="mt-2 text-xs text-muted-foreground">Dated history unavailable on this API version.</p>}
      </>}
    </section>
  );
}
