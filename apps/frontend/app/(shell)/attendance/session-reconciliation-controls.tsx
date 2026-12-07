"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { OfferingView, ReconciliationCategory, ReconciliationSessionKey, SessionReconciliationView } from "@dse-pms/shared-types";
import { protectedQueryKey } from "@/lib/query-client";
import { teachingSessionReconciliationApi as reconciliationApi } from "@/lib/teaching-session-reconciliation";
import type { AttendanceWeekOverview } from "./attendance-week-progress";
import { MOBILE_ATTENDANCE_LAYOUT } from "./mobile-attendance-layout";
import { reconciliationKeys, type ReconciliationIndicator } from "./session-reconciliation-state";

const categories: Record<ReconciliationCategory, string> = {
  HELD_ATTENDANCE_MISSING: "Class held — attendance not recorded",
  CANCELLED_REPORTED: "Cancellation reported",
  LEAVE_REPORTED: "Lecturer leave reported",
  RESCHEDULED_REPORTED: "Rescheduling reported",
  HOLIDAY_REPORTED: "Holiday reported",
  ALTERNATIVE_ACTIVITY_REPORTED: "Alternative academic activity reported",
  OTHER: "Other",
  UNKNOWN: "Unknown — unresolved",
};

function keyFor(userId: string, key: ReconciliationSessionKey) {
  return protectedQueryKey({ userId }, "teaching-session-reconciliation", key.offeringId, key.meetingId, key.date);
}

function overviewKey(userId: string, offeringId: string) {
  return protectedQueryKey({ userId }, "teaching-session-reconciliation-overview", offeringId);
}

type WeekIndicator = ReconciliationIndicator | "pending" | "unavailable";

export function useReconciliationWeekIndicators(offering: OfferingView | undefined, userId: string | undefined, overview: AttendanceWeekOverview, ready: boolean, savedDates: readonly string[]) {
  // Fetch the stable semester keys independently of the attendance-history read.
  // The result contains indicators only, not detailed private reasons.
  const scheduled = offering && userId ? overview.weeks
    .filter((week) => week.week <= overview.currentWeek)
    .map((week) => ({ week: week.week, keys: week.dates.flatMap((date) => reconciliationKeys(offering,date)) })) : [];
  const requests = scheduled.flatMap((group) => group.keys).slice(0,128);
  const offeringId = offering?.id ?? "";
  const query = useQuery({
    queryKey: [...overviewKey(userId ?? "pending",offeringId),JSON.stringify(requests)],
    queryFn: async () => {
      const batches = Array.from({length:Math.ceil(requests.length/32)},(_,index) => requests.slice(index*32,index*32+32));
      return (await Promise.all(batches.map((keys) => reconciliationApi.overview(offeringId,keys)))).flat();
    },
    enabled: Boolean(offeringId && userId && requests.length),
    retry: false, staleTime: 45_000,
  });
  const keyOf = (key: ReconciliationSessionKey) => JSON.stringify([key.meetingId,key.date]);
  const byKey = new Map((query.isSuccess ? query.data : []).map((item) => [keyOf(item.key),item.indicator]));
  const indicators = new Map<number, WeekIndicator>();
  if (!ready) return indicators;
  for (const week of overview.weeks.filter((item) => item.status === "missing")) {
    const group = scheduled.find((item) => item.week === week.week);
    const keys = group?.keys.filter((key) => !savedDates.includes(key.date)) ?? [];
    if (requests.length && query.isPending) { indicators.set(week.week,"pending"); continue; }
    if (!query.isSuccess || !keys.length || keys.some((key) => !byKey.has(keyOf(key)))) {
      indicators.set(week.week,"unavailable"); continue;
    }
    const states = keys.map((key) => byKey.get(keyOf(key)));
    if (states.every((state) => state === "explained")) indicators.set(week.week,"explained");
    else if (states.every((state) => state != null)) indicators.set(week.week,"attention");
  }
  return indicators;
}

export function SessionReconciliationControls({ offering, date, userId, disabled }: {
  offering: OfferingView; date: string; userId: string; disabled: boolean;
}) {
  const keys = reconciliationKeys(offering, date);
  const [open, setOpen] = useState(false);
  const [meetingId, setMeetingId] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  const selected = keys.length === 1 ? keys[0] : keys.find((key) => key.meetingId === meetingId);
  return <>
    <button type="button" disabled={disabled || keys.length === 0} onClick={() => setOpen(true)}
      className={`${MOBILE_ATTENDANCE_LAYOUT.secondaryAction} w-full shrink-0 md:w-auto`}>Reconcile Session</button>
    {open ? <dialog ref={dialog} onCancel={(event) => event.preventDefault()} aria-labelledby="reconcile-title"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/60">
      <h2 id="reconcile-title" className="font-semibold">Reconcile Teaching Session</h2>
      <p className="mt-1 text-sm text-muted-foreground">{offering.course?.code} · {offering.sectionCode} · {date}</p>
      <p className="mt-2 text-xs text-muted-foreground">A report is not official delivery, approved leave, a replacement schedule, or student attendance. Do not include confidential medical or leave details.</p>
      {keys.length > 1 ? <label className="mt-3 block text-sm">Scheduled meeting
        <select value={meetingId} onChange={(event) => setMeetingId(event.target.value)} disabled={Boolean(selected)}
          className="mt-1 w-full rounded-md border border-input bg-background p-2">
          <option value="">Choose exact meeting</option>
          {offering.meetings.filter((meeting) => keys.some((key) => key.meetingId === meeting.id)).map((meeting) => <option key={meeting.id} value={meeting.id}>{meeting.startTime} – {meeting.endTime} · {meeting.id.slice(0, 8)}</option>)}
        </select>
      </label> : null}
      {selected ? <SessionExplanation key={selected.meetingId} sessionKey={selected} userId={userId} onClose={() => { setOpen(false); setMeetingId(""); }} /> :
        <button type="button" className="mt-4 rounded-md border border-border px-4 py-2 text-sm" onClick={() => setOpen(false)}>Close</button>}
    </dialog> : null}
  </>;
}

function SessionExplanation({ sessionKey, userId, onClose }: { sessionKey: ReconciliationSessionKey; userId: string; onClose: () => void }) {
  const query = useQuery({ queryKey: keyFor(userId, sessionKey), queryFn: () => reconciliationApi.get(sessionKey), retry: false, staleTime: 0 });
  if (!query.isSuccess) return <div className="mt-4 space-y-2">
    <p role={query.isError ? "alert" : "status"} className="text-sm">{query.isError ? "Unable to load this exact session. Verify meeting assignment or retry." : "Loading session…"}</p>
    {query.isError ? <button type="button" onClick={() => { void query.refetch(); }} className="rounded-md border border-border px-3 py-2 text-sm">Retry</button> : null}
    <button type="button" onClick={onClose} className="rounded-md border border-border px-3 py-2 text-sm">Close</button>
  </div>;
  return <ExplanationForm view={query.data} sessionKey={sessionKey} userId={userId} onClose={onClose} />;
}

function ExplanationForm({ view, sessionKey, userId, onClose }: { view: SessionReconciliationView; sessionKey: ReconciliationSessionKey; userId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  // Freeze the revision reviewed by the lecturer. A background refresh must
  // never silently authorize overwriting another revision.
  const [revision, setRevision] = useState(view.current?.revision ?? 0);
  const [category, setCategory] = useState<ReconciliationCategory>(view.current?.newSnapshot.category ?? "HELD_ATTENDANCE_MISSING");
  const [reason, setReason] = useState(view.current?.newSnapshot.reason ?? "");
  const [initialReason, setInitialReason] = useState(reason);
  const [initialCategory, setInitialCategory] = useState(category);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const stale = revision !== (view.current?.revision ?? 0);
  const dirty = reason !== initialReason || category !== initialCategory;
  function close() {
    if (!saving && (!dirty || window.confirm("Discard the unsaved session explanation?"))) onClose();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!view.canSubmit || saving || stale || !reason.trim() || reason.trim().length > 500) return;
    setSaving(true); setError(""); setSaved(false);
    try {
      const result = await reconciliationApi.submit(sessionKey, { category, reason: reason.trim(), expectedRevision: revision });
      setRevision(result.event.revision); setInitialReason(reason); setInitialCategory(category); setSaved(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keyFor(userId, sessionKey) }),
        queryClient.invalidateQueries({ queryKey: overviewKey(userId, sessionKey.offeringId) }),
      ]);
    } catch {
      setError("Could not save the explanation. Your draft is retained. Close and reopen to review any conflicting revision before retrying.");
    } finally { setSaving(false); }
  }
  return <form onSubmit={(event) => { void submit(event); }} className="mt-4 space-y-3">
    <p className="text-sm">{view.scheduledStartTime} – {view.scheduledEndTime} · Register: {view.evidence.register} · {view.current?.newSnapshot.state.replaceAll("_", " ") ?? (view.historicalStatusReason != null ? "HISTORICAL STATUS" : "UNRESOLVED")}</p>
    {!view.current && view.historicalStatusReason != null ? <div className="rounded-md border border-border p-3 text-sm">
      <p className="font-medium">Previously recorded status: {view.evidence.officialStatus}</p>
      <p className="mt-1 whitespace-pre-wrap break-words">{view.historicalStatusReason.trim() || "No reason recorded."}</p>
      <p className="mt-1 text-xs text-muted-foreground">Historical status (read-only). Not a new reconciliation report or student attendance record.</p>
    </div> : null}
    {view.evidenceChanged ? <p role="status" className="text-sm text-muted-foreground">Official evidence has changed since this explanation.</p> : null}
    <label className="block text-sm font-medium">What happened?
      <select value={category} onChange={(event) => setCategory(event.target.value as ReconciliationCategory)} disabled={!view.canSubmit || saving}
        className="mt-1 w-full rounded-md border border-input bg-background p-2 text-sm">
        {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="block text-sm font-medium">Reason (required)
      <textarea required maxLength={500} rows={4} value={reason} onChange={(event) => setReason(event.target.value)} readOnly={!view.canSubmit || saving}
        className="mt-1 w-full rounded-md border border-input bg-background p-3 text-sm" />
    </label>
    <p className="text-xs text-muted-foreground">{reason.length}/500 characters. Replacement dates require the separate official rescheduling process.</p>
    {!view.canSubmit ? <p className="text-sm text-muted-foreground">Read-only: the session has not ended or you are not authorized to submit or revise this report.</p> : null}
    {stale ? <p role="alert" className="text-sm text-destructive">A newer revision exists. Close and reopen to review it.</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {saved ? <p role="status" className="text-sm text-foreground">Explanation saved. No student attendance was changed.</p> : null}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" onClick={close} disabled={saving} className="rounded-md border border-border px-4 py-2 text-sm">Close</button>
      {view.canSubmit ? <button type="submit" disabled={saving || stale || !reason.trim()} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : "Save explanation"}</button> : null}
    </div>
  </form>;
}
