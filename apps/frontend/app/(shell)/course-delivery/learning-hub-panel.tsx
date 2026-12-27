"use client";

import { useEffect, useState } from "react";
import { PublishLearningHubLessonSchema, type LearningHubLessonContent, type LearningHubStaffIndex, type LearningHubStaffRoster, type LearningHubStaffSubmission } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { learningHubApi } from "@/lib/learning-hub-api";
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : "Learning Hub request failed";
const initialContent = (): LearningHubLessonContent => ({
  title: "", preparation: "", inClass: "", task: "",
  starter: { html: "<main><h1>My page</h1></main>", css: "", js: "" },
  questions: Array.from({ length: 5 }, () => ({ prompt: "", options: ["", "", "", ""], correct: 0, concept: "", explanation: "" })),
});
const inputClass = "w-full rounded-lg border border-border bg-background p-2 text-sm";
function Field({ label, value, onChange, maxLength, multiline = false }: { label: string; value: string; onChange: (value: string) => void; maxLength: number; multiline?: boolean }) {
  return <label className="block space-y-1 text-sm font-medium"><span>{label}</span>{multiline ? <textarea value={value} onChange={(e) => onChange(e.target.value)} maxLength={maxLength} className={inputClass + " min-h-20"} /> : <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={maxLength} className={inputClass} />}</label>;
}

export function LearningHubPanel({ offeringId }: { offeringId: string }) {
  const [index, setIndex] = useState<LearningHubStaffIndex | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [view, setView] = useState<"roster" | "publish">("roster");
  useEffect(() => {
    let live = true;
    learningHubApi.index(offeringId).then((result) => { if (live) { setIndex(result); setError(""); } }).catch((reason: unknown) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [offeringId, refresh]);
  if (error) return <div role="alert" className="space-y-2 rounded-lg border border-border p-4"><p>{error}</p><Button variant="outline" onClick={() => { setError(""); setIndex(null); setRefresh((n) => n + 1); }}>Retry</Button></div>;
  if (!index) return <p role="status" className="text-sm">Loading Learning Hub…</p>;
  return <section className="space-y-4 rounded-xl border border-border bg-card p-4">
    <h3 className="text-lg font-semibold">Interactive Learning Hub</h3><p className="text-sm text-muted-foreground">Formative pilot only. These records are separate from official assessment results, attendance and CLO attainment.</p>
    <div className="flex flex-wrap gap-2"><Button variant={view === "roster" ? "default" : "outline"} onClick={() => setView("roster")}>Readiness and submissions</Button><Button variant={view === "publish" ? "default" : "outline"} onClick={() => setView("publish")}>Publish reviewed lesson</Button></div>
    {view === "publish" ? <PublishForm offeringId={offeringId} index={index} onPublished={() => { setView("roster"); setIndex(null); setRefresh((n) => n + 1); }} /> : <RosterWorkspace offeringId={offeringId} index={index} />}
  </section>;
}

function PublishForm({ offeringId, index, onPublished }: { offeringId: string; index: LearningHubStaffIndex; onPublished: () => void }) {
  const [weekId, setWeekId] = useState(index.weeks[0]?.id ?? "");
  const [content, setContent] = useState(initialContent);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = Math.max(0, ...index.versions.filter((v) => v.weekId === weekId).map((v) => v.version));
  const changeQuestion = (i: number, patch: Partial<LearningHubLessonContent["questions"][number]>) => {
    setReviewed(false);
    setContent((old) => ({ ...old, questions: old.questions.map((q, j) => i === j ? { ...q, ...patch } : q) }));
  };
  const change = <K extends keyof LearningHubLessonContent>(key: K, value: LearningHubLessonContent[K]) => {
    setReviewed(false); setContent((old) => ({ ...old, [key]: value }));
  };
  const publish = async () => {
    setError("");
    const parsed = PublishLearningHubLessonSchema.safeParse({ weekId, expectedVersion: version, reviewed, content });
    if (!parsed.success) { setError(parsed.error.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ")); return; }
    setBusy(true);
    try { await learningHubApi.publish(offeringId, parsed.data); onPublished(); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  };
  return <div className="space-y-4"><p className="text-sm text-muted-foreground">Choose an exact approved week. Review the actual content before publishing an immutable version. This simple authoring form has no draft autosave.</p>
    <label className="block space-y-1 text-sm font-medium">Approved teaching week<select value={weekId} onChange={(e) => { setWeekId(e.target.value); setReviewed(false); }} className={inputClass}>{index.weeks.map((w) => <option key={w.id} value={w.id}>Week {w.week} · {w.topic}</option>)}</select></label>
    <p className="text-sm">Publishing version {version + 1}. Earlier submissions remain attached to their original version.</p>
    <Field label="Lesson title" value={content.title} maxLength={160} onChange={(v) => change("title", v)} />
    <Field label="Preparation / concept explanation" multiline value={content.preparation} maxLength={3000} onChange={(v) => change("preparation", v)} />
    <Field label="In-class activities" multiline value={content.inClass} maxLength={3000} onChange={(v) => change("inClass", v)} />
    <Field label="Practical challenge and after-class instructions" multiline value={content.task} maxLength={3000} onChange={(v) => change("task", v)} />
    {(["html", "css", "js"] as const).map((key) => <Field key={key} label={"Starter " + key.toUpperCase()} multiline value={content.starter[key]} maxLength={12000} onChange={(v) => change("starter", { ...content.starter, [key]: v })} />)}
    <h4 className="font-semibold">Five readiness questions</h4>
    {content.questions.map((q, i) => <details key={i} className="space-y-3 rounded-xl border border-border p-3" open><summary className="cursor-pointer font-medium">Question {i + 1}</summary>
      <Field label="Concept" value={q.concept} maxLength={120} onChange={(v) => changeQuestion(i, { concept: v })} />
      <Field label="Question" value={q.prompt} maxLength={400} onChange={(v) => changeQuestion(i, { prompt: v })} />
      {q.options.map((option, j) => <Field key={j} label={"Option " + (j + 1)} value={option} maxLength={200} onChange={(v) => changeQuestion(i, { options: q.options.map((o, k) => k === j ? v : o) })} />)}
      <label className="block space-y-1 text-sm font-medium">Correct answer<select value={q.correct} className={inputClass} onChange={(e) => changeQuestion(i, { correct: Number(e.target.value) })}>{q.options.map((_, j) => <option key={j} value={j}>Option {j + 1}</option>)}</select></label>
      <Field label="Explanation after submission" multiline value={q.explanation} maxLength={500} onChange={(v) => changeQuestion(i, { explanation: v })} />
    </details>)}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /><span>I reviewed this lesson against the selected approved week and confirm it is formative only. Publish an immutable version for enrolled students.</span></label>
    {error && <p role="alert" className="break-words rounded-lg border border-border p-3 text-sm">{error}</p>}
    <Button disabled={busy || !reviewed || !weekId} onClick={publish}>{busy ? "Publishing…" : "Publish lesson version"}</Button>
  </div>;
}

function RosterWorkspace({ offeringId, index }: { offeringId: string; index: LearningHubStaffIndex }) {
  const [lessonId, setLessonId] = useState(index.versions[0]?.id ?? "");
  if (!index.versions.length) return <p className="text-sm text-muted-foreground">No interactive lesson is published. Publish a reviewed lesson to see student progress.</p>;
  return <div className="space-y-3"><label className="block space-y-1 text-sm font-medium">Lesson version<select className={inputClass} value={lessonId} onChange={(e) => setLessonId(e.target.value)}>{index.versions.map((v) => <option key={v.id} value={v.id}>Week {index.weeks.find((w) => w.id === v.weekId)?.week} · {v.title} · v{v.version}</option>)}</select></label><Roster key={lessonId} offeringId={offeringId} lessonId={lessonId} /></div>;
}

function Roster({ offeringId, lessonId }: { offeringId: string; lessonId: string }) {
  const [data, setData] = useState<LearningHubStaffRoster | null>(null);
  const [detailId, setDetailId] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    learningHubApi.roster(offeringId, lessonId).then((result) => { if (live) { setData(result); setError(""); } }).catch((reason: unknown) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [offeringId, lessonId, refresh]);
  if (error) return <div role="alert"><p>{error}</p><Button variant="outline" onClick={() => { setError(""); setRefresh((n) => n + 1); }}>Retry</Button></div>;
  if (!data) return <p role="status" className="text-sm">Loading roster…</p>;
  const ready = data.rows.filter((r) => r.readiness !== null), submitted = data.rows.filter((r) => r.submission !== null);
  const avg = ready.length ? Math.round(ready.reduce((n, r) => n + r.readiness!.score, 0) / ready.length * 20) : null;
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[["Current roster", data.rows.length], ["Readiness recorded", ready.length], ["Practice submitted", submitted.length], ["Average readiness", avg === null ? "—" : avg + "%"]].map(([k, v]) => <div key={k} className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="text-2xl font-semibold">{v}</p></div>)}</div>
    <div className="space-y-2"><h4 className="font-semibold">Question understanding</h4>{data.questions.map((q, i) => <div key={i} className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-32">{q.concept}</span><progress className="min-w-20 flex-1" max={Math.max(1, q.answeredCount)} value={q.correctCount} /><span>{q.answeredCount ? q.correctCount + "/" + q.answeredCount : "No responses"}</span></div>)}</div>
    <p className="text-sm text-muted-foreground">Missing readiness is not zero. Counts use the current enrollment roster; earlier enrollment snapshots are preserved separately.</p>
    <div className="overflow-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-border"><th className="p-2">Student</th><th className="p-2">Readiness</th><th className="p-2">Question or difficulty</th><th className="p-2">Practice</th></tr></thead><tbody>{data.rows.map((row) => <tr key={row.enrollmentId} className="border-b border-border"><td className="p-2 font-medium">{row.studentName}<div className="text-xs text-muted-foreground">{row.studentCode}</div></td><td className="p-2">{row.readiness ? row.readiness.score + "/5" : "Not submitted"}</td><td className="max-w-64 break-words p-2">{row.readiness?.note || "—"}</td><td className="p-2">{row.submission ? <Button variant="outline" size="sm" onClick={() => setDetailId(row.submission!.id)}>{row.submission.feedback ? "View reviewed" : "Review"}</Button> : "Not submitted"}</td></tr>)}</tbody></table></div>
    {detailId && <SubmissionDetail key={detailId} offeringId={offeringId} submissionId={detailId} onClose={() => setDetailId("")} onChanged={() => setRefresh((n) => n + 1)} />}
    <Button variant="outline" onClick={() => setRefresh((n) => n + 1)}>Refresh roster</Button>
  </div>;
}

function SubmissionDetail({ offeringId, submissionId, onClose, onChanged }: { offeringId: string; submissionId: string; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<LearningHubStaffSubmission | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    learningHubApi.submission(offeringId, submissionId).then((result) => { if (live) setData(result); }).catch((reason: unknown) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [offeringId, submissionId]);
  const submit = async () => {
    if (!data || !message.trim() || busy) return;
    setBusy(true); setError("");
    try { const receipt = await learningHubApi.feedback(offeringId, submissionId, { text: message }); setData({ ...data, ...receipt }); onChanged(); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  };
  return <div className="space-y-3 rounded-xl border border-border p-4">
    <div className="flex justify-between gap-2"><h4 className="font-semibold">Submitted practical work</h4><Button variant="outline" onClick={onClose}>Close</Button></div>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {data ? <><p className="whitespace-pre-wrap break-words text-sm">{data.reflection}</p>{(["html", "css", "js"] as const).map((key) => <details key={key}><summary className="cursor-pointer text-sm font-medium">{key.toUpperCase()} source</summary><pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-sm">{data[key]}</pre></details>)}<p className="text-xs text-muted-foreground">Student source is displayed as text, not executed.</p>
      {data.feedback !== null ? <p className="whitespace-pre-wrap break-words text-sm"><strong>Feedback:</strong> {data.feedback}</p> : <><Field label="Formative feedback (visible to student, recorded once)" multiline value={message} maxLength={2000} onChange={setMessage} /><Button disabled={busy || !message.trim()} onClick={submit}>Record feedback</Button></>}
    </> : <p className="text-sm">Loading submission…</p>}
  </div>;
}
