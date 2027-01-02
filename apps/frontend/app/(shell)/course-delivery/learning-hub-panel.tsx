"use client";

import { useEffect, useState } from "react";
import { LEARNING_HUB_READING_MAX, CreateLearningHubLibraryVersionSchema, PublishLearningHubBatchSchema, type LearningHubLibraryDetail, type LearningHubLessonContent, type LearningHubStaffIndex, type LearningHubStaffRoster, type LearningHubStaffSubmission } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { learningHubApi } from "@/lib/learning-hub-api";
import { MarkdownField } from "@/components/markdown-field";
import { LessonMarkdown } from "@/components/lesson-markdown";
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : "Learning Hub request failed";
const initialContent = (): LearningHubLessonContent => ({
  title: "", preparation: "", inClass: "", task: "",
  starter: { html: "<main><h1>My page</h1></main>", css: "", js: "" },
  questions: Array.from({ length: 5 }, () => ({ prompt: "", options: ["", "", "", ""], correct: 0, concept: "", explanation: "" })),
});
const inputClass = "w-full min-w-0 max-w-full rounded-lg border border-border bg-background p-2 text-sm";
function Field({ label, value, onChange, maxLength, multiline = false }: { label: string; value: string; onChange: (value: string) => void; maxLength: number; multiline?: boolean }) {
  return <label className="block space-y-1 text-sm font-medium"><span>{label}</span>{multiline ? <textarea value={value} onChange={(e) => onChange(e.target.value)} maxLength={maxLength} className={inputClass + " min-h-20"} /> : <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={maxLength} className={inputClass} />}</label>;
}

export function LearningHubPanel({ offeringId }: { offeringId: string }) {
  const [index, setIndex] = useState<LearningHubStaffIndex | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [view, setView] = useState<"roster" | "author" | "publish">("roster");
  useEffect(() => {
    let live = true;
    learningHubApi.index(offeringId).then((result) => { if (live) { setIndex(result); setError(""); } }).catch((reason: unknown) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [offeringId, refresh]);
  if (error) return <div role="alert" className="space-y-2 rounded-lg border border-border p-4"><p>{error}</p><Button variant="outline" onClick={() => { setError(""); setIndex(null); setRefresh((n) => n + 1); }}>Retry</Button></div>;
  if (!index) return <p role="status" className="text-sm">Loading Learning Hub…</p>;
  return <section className="space-y-4 rounded-xl border border-border bg-card p-4">
    <h3 className="text-lg font-semibold">Interactive Learning Hub</h3><p className="text-sm text-muted-foreground">Formative pilot only. These records are separate from official assessment results, attendance and CLO attainment.</p>
    <div className="flex flex-wrap gap-2"><Button variant={view === "roster" ? "default" : "outline"} onClick={() => setView("roster")}>Readiness and submissions</Button><Button variant={view === "author" ? "default" : "outline"} onClick={() => setView("author")}>Create library version</Button><Button variant={view === "publish" ? "default" : "outline"} onClick={() => setView("publish")}>Publish to classes</Button></div>
    {view === "author" ? <PublishForm offeringId={offeringId} index={index} onPublished={() => { setView("publish"); setIndex(null); setRefresh((n) => n + 1); }} /> : view === "publish" ? <LibraryWorkspace offeringId={offeringId} index={index} onPublished={() => { setView("roster"); setIndex(null); setRefresh((n) => n + 1); }} /> : <RosterWorkspace offeringId={offeringId} index={index} />}
  </section>;
}

function PublishForm({ offeringId, index, onPublished }: { offeringId: string; index: LearningHubStaffIndex; onPublished: () => void }) {
  const [weekId, setWeekId] = useState(index.weeks[0]?.id ?? "");
  const [content, setContent] = useState(initialContent);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copyId, setCopyId] = useState("");
  const anchorSpec = index.targets.find((t) => t.offeringId === offeringId)?.courseSpecId;
  const version = Math.max(0, ...index.library.filter((v) => v.weekId === weekId && v.courseSpecId === anchorSpec).map((v) => v.version));
  const copy = async () => {
    if (!copyId || busy) return;
    setBusy(true); setError(""); setReviewed(false);
    try { const selected = await learningHubApi.libraryDetail(offeringId, copyId); setContent(selected.content); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  };
  const changeQuestion = (i: number, patch: Partial<LearningHubLessonContent["questions"][number]>) => {
    setReviewed(false);
    setContent((old) => ({ ...old, questions: old.questions.map((q, j) => i === j ? { ...q, ...patch } : q) }));
  };
  const change = <K extends keyof LearningHubLessonContent>(key: K, value: LearningHubLessonContent[K]) => {
    setReviewed(false); setContent((old) => ({ ...old, [key]: value }));
  };
  const publish = async () => {
    setError("");
    const parsed = CreateLearningHubLibraryVersionSchema.safeParse({ weekId, expectedVersion: version, reviewed, content });
    if (!parsed.success) { setError(parsed.error.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ")); return; }
    setBusy(true);
    try { await learningHubApi.createLibrary(offeringId, parsed.data); onPublished(); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  };
  return <div className="space-y-4"><p className="text-sm text-muted-foreground">Create shared content once. Save an immutable reviewed library version; students cannot see it until it is published to their class. Use the formatting toolbar, paste Markdown or import a .md file. Preview before saving; media syntax opens a link rather than an embedded external image.</p>
    <label className="block space-y-1 text-sm font-medium">Approved teaching week<select value={weekId} onChange={(e) => { setWeekId(e.target.value); setReviewed(false); }} className={inputClass}>{index.weeks.map((w) => <option key={w.id} value={w.id}>Week {w.week} · {w.topic}</option>)}</select></label>
    <p className="text-sm">Library version {version + 1} for this approved week. Earlier published versions remain unchanged.</p>
    {index.library.length > 0 && <div className="flex flex-wrap gap-2"><select aria-label="Copy existing library version" className={inputClass} value={copyId} onChange={(e) => setCopyId(e.target.value)}><option value="">Start from existing content (optional)</option>{index.library.map((v) => <option key={v.id} value={v.id}>{v.title} · Week {v.week} · v{v.version}</option>)}</select><Button variant="outline" disabled={!copyId || busy} onClick={copy}>Load content for editing</Button></div>}
    <Field label="Lesson title" value={content.title} maxLength={160} onChange={(v) => change("title", v)} />
    <MarkdownField label="Read — core explanation" value={content.preparation} maxLength={3000} onChange={(v) => change("preparation", v)} />
    <MarkdownField label="Try — guided activities" value={content.inClass} maxLength={3000} onChange={(v) => change("inClass", v)} />
    <MarkdownField label="Test — practical challenge" value={content.task} maxLength={3000} onChange={(v) => change("task", v)} />
    {(["html", "css", "js"] as const).map((key) => <Field key={key} label={"Starter " + key.toUpperCase()} multiline value={content.starter[key]} maxLength={12000} onChange={(v) => change("starter", { ...content.starter, [key]: v })} />)}
    <section className="space-y-3 rounded-xl border border-border p-3">
      <h4 className="font-semibold">Read — textbook chapter (one main reading recommended)</h4>
      <p className="text-sm text-muted-foreground">If provided, these replace the core explanation on the student Read page. Leave blank to use the core explanation above.</p>
      {(content.reading ?? []).map((block, i) => <div key={i} className="space-y-2 rounded-lg border border-border p-3">
        <Field label={"Reading title " + (i + 1)} value={block.title} maxLength={160} onChange={v => change("reading", (content.reading ?? []).map((b, j) => j === i ? { ...b, title: v } : b))} />
        <MarkdownField label={"Reading text " + (i + 1)} value={block.text} allowYouTube maxLength={LEARNING_HUB_READING_MAX} onChange={v => change("reading", (content.reading ?? []).map((b, j) => j === i ? { ...b, text: v } : b))} />
        <Button variant="outline" onClick={() => change("reading", (content.reading ?? []).filter((_, j) => j !== i))}>Remove reading {i + 1}</Button>
      </div>)}
      <Button variant="outline" disabled={(content.reading?.length ?? 0) >= 12} onClick={() => change("reading", [...(content.reading ?? []), { title: "", text: "" }])}>Add reading section</Button>
    </section>
    <section className="space-y-3 rounded-xl border border-border p-3">
      <h4 className="font-semibold">Try — runnable examples (optional)</h4>
      <p className="text-sm text-muted-foreground">Each example has its own editable code. The challenge starter above remains separate from examples.</p>
      {(content.examples ?? []).map((example, i) => <div key={i} className="space-y-2 rounded-lg border border-border p-3">
        <Field label={"Example title " + (i + 1)} value={example.title} maxLength={160} onChange={v => change("examples", (content.examples ?? []).map((b, j) => j === i ? { ...b, title: v } : b))} />
        <MarkdownField label={"Example explanation " + (i + 1)} value={example.explanation} maxLength={1500} onChange={v => change("examples", (content.examples ?? []).map((b, j) => j === i ? { ...b, explanation: v } : b))} />
        {(["html","css","js"] as const).map(key => <Field key={key} label={"Example " + (i + 1) + " " + key.toUpperCase()} multiline value={example.starter[key]} maxLength={12000} onChange={v => change("examples", (content.examples ?? []).map((b, j) => j === i ? { ...b, starter: { ...b.starter, [key]: v } } : b))} />)}
        <Button variant="outline" onClick={() => change("examples", (content.examples ?? []).filter((_, j) => j !== i))}>Remove example {i + 1}</Button>
      </div>)}
      <Button variant="outline" disabled={(content.examples?.length ?? 0) >= 8} onClick={() => change("examples", [...(content.examples ?? []), { title: "", explanation: "", starter: { html: "", css: "", js: "" } }])}>Add runnable example</Button>
    </section>
    <section className="space-y-3 rounded-xl border border-border p-3">
      <h4 className="font-semibold">Test — self-check criteria (optional)</h4>
      <p className="text-sm text-muted-foreground">Write observable expected results. Students check them manually; these are not automatic grades.</p>
      {(content.checks ?? []).map((check, i) => <div key={i} className="space-y-2">
        <Field label={"Test criterion " + (i + 1)} value={check} maxLength={240} onChange={v => change("checks", (content.checks ?? []).map((b, j) => j === i ? v : b))} />
        <Button variant="outline" onClick={() => change("checks", (content.checks ?? []).filter((_, j) => j !== i))}>Remove criterion {i + 1}</Button>
      </div>)}
      <Button variant="outline" disabled={(content.checks?.length ?? 0) >= 12} onClick={() => change("checks", [...(content.checks ?? []), ""])}>Add test criterion</Button>
    </section>
    <h4 className="font-semibold">Quiz — five formative questions</h4>
    {content.questions.map((q, i) => <details key={i} className="space-y-3 rounded-xl border border-border p-3" open><summary className="cursor-pointer font-medium">Question {i + 1}</summary>
      <Field label="Concept" value={q.concept} maxLength={120} onChange={(v) => changeQuestion(i, { concept: v })} />
      <Field label="Question" value={q.prompt} maxLength={400} onChange={(v) => changeQuestion(i, { prompt: v })} />
      {q.options.map((option, j) => <Field key={j} label={"Option " + (j + 1)} value={option} maxLength={200} onChange={(v) => changeQuestion(i, { options: q.options.map((o, k) => k === j ? v : o) })} />)}
      <label className="block space-y-1 text-sm font-medium">Correct answer<select value={q.correct} className={inputClass} onChange={(e) => changeQuestion(i, { correct: Number(e.target.value) })}>{q.options.map((_, j) => <option key={j} value={j}>Option {j + 1}</option>)}</select></label>
      <Field label="Explanation after submission" multiline value={q.explanation} maxLength={500} onChange={(v) => changeQuestion(i, { explanation: v })} />
    </details>)}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /><span>I reviewed this lesson against the selected approved week and confirm it is formative only. Save an immutable library version, not yet visible to students.</span></label>
    {error && <p role="alert" className="break-words rounded-lg border border-border p-3 text-sm">{error}</p>}
    <Button disabled={busy || !reviewed || !weekId} onClick={publish}>{busy ? "Saving…" : "Save reviewed library version"}</Button>
  </div>;
}

type TargetDraft = { selected: boolean; weekId: string; opensAt: string; readinessDueAt: string; practiceDueAt: string };
const blankTarget = (): TargetDraft => ({ selected: false, weekId: "", opensAt: "", readinessDueAt: "", practiceDueAt: "" });

function LibraryWorkspace({ offeringId, index, onPublished }: { offeringId: string; index: LearningHubStaffIndex; onPublished: () => void }) {
  const [id, setId] = useState(index.library[0]?.id ?? "");
  if (!index.library.length) return <p className="text-sm text-muted-foreground">Create a reviewed library version first.</p>;
  return <div className="space-y-4">
    <label className="block space-y-1 text-sm font-medium">Shared lesson version<select className={inputClass} value={id} onChange={(e) => setId(e.target.value)}>{index.library.map((v) => <option key={v.id} value={v.id}>{v.title} · source Week {v.week} · v{v.version} · {v.createdAt.slice(0,10)}</option>)}</select></label>
    <BatchPublisher key={id} offeringId={offeringId} index={index} libraryId={id} onPublished={onPublished} />
  </div>;
}

function BatchPublisher({ offeringId, index, libraryId, onPublished }: { offeringId: string; index: LearningHubStaffIndex; libraryId: string; onPublished: () => void }) {
  const [detail, setDetail] = useState<LearningHubLibraryDetail | null>(null);
  const [drafts, setDrafts] = useState<Record<string, TargetDraft>>({});
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    learningHubApi.libraryDetail(offeringId, libraryId).then((d) => { if (live) setDetail(d); }).catch((reason: unknown) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [offeringId, libraryId]);
  const update = (id: string, patch: Partial<TargetDraft>) => {
    setReviewed(false); setDrafts((old) => ({ ...old, [id]: { ...(old[id] ?? blankTarget()), ...patch } }));
  };
  const selected = index.targets.filter((t) => drafts[t.offeringId]?.selected);
  const publish = async () => {
    if (busy || !detail || !reviewed) return;
    setError("");
    const targets = selected.map((t) => {
      const draft = drafts[t.offeringId]!;
      const week = t.weeks.find((w) => w.id === draft.weekId);
      const iso = (value: string) => { const d = new Date(value); return Number.isFinite(d.getTime()) ? d.toISOString() : ""; };
      return { offeringId: t.offeringId, weekId: draft.weekId, expectedVersion: week?.latestVersion ?? 0,
        schedule: { opensAt: iso(draft.opensAt), readinessDueAt: iso(draft.readinessDueAt), practiceDueAt: iso(draft.practiceDueAt) } };
    });
    const parsed = PublishLearningHubBatchSchema.safeParse({ libraryVersionId: libraryId, targets, reviewed });
    if (!parsed.success) { setError("Choose a week and increasing opening, readiness and practice times for every selected class."); return; }
    setBusy(true);
    try { await learningHubApi.publishBatch(offeringId, parsed.data); onPublished(); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  };
  return <div className="space-y-4">
    {detail && <details className="rounded-lg border border-border p-3"><summary className="font-medium cursor-pointer">Review source lesson and answer key (staff only)</summary><div className="space-y-2 break-words text-sm">
      <p>{detail.title} — source Week {detail.week}: {detail.topic}</p>
      <h5 className="font-semibold">Read</h5>
      {detail.content.reading?.length ? detail.content.reading.map((block,i) => <div key={i} className="space-y-2"><h6 className="font-semibold">{block.title}</h6><LessonMarkdown source={block.text}/></div>) : <LessonMarkdown source={detail.content.preparation}/>}
      <h5 className="font-semibold">Try</h5><LessonMarkdown source={detail.content.inClass}/>
      {detail.content.examples?.map((example,i) => <div key={i} className="space-y-2"><h6 className="font-medium">{example.title}</h6><LessonMarkdown source={example.explanation}/></div>)}
      <h5 className="font-semibold">Test</h5><LessonMarkdown source={detail.content.task}/>
      {(["html","css","js"] as const).map((k) => <pre key={k} className="whitespace-pre-wrap break-words">{detail.content.starter[k]}</pre>)}
      {detail.content.questions.map((q,i) => <p key={i}>{q.prompt} — {q.options[q.correct]} ({q.explanation})</p>)}
    </div></details>}
    <p className="text-sm text-muted-foreground">Select each authorized class and its exact approved week. Enter dates in your browser’s local time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}); saved times are absolute. Deadlines are exclusive. New versions cannot overlap existing scheduled practice windows.</p>
    {index.targets.map((target) => {
      const draft = drafts[target.offeringId] ?? blankTarget();
      return <div key={target.offeringId} className="space-y-3 rounded-xl border border-border p-3">
        <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={draft.selected} disabled={busy} onChange={(e) => update(target.offeringId, { selected: e.target.checked })} />{target.term} · {target.sectionCode}</label>
        {draft.selected && <><label className="block space-y-1 text-sm">Approved destination week<select className={inputClass} value={draft.weekId} onChange={(e) => update(target.offeringId, { weekId: e.target.value })}><option value="">Choose week explicitly</option>{target.weeks.map((w) => <option key={w.id} value={w.id}>Week {w.week} · {w.topic} (next publication v{w.latestVersion + 1})</option>)}</select></label>
          {detail && detail.courseSpecId !== target.courseSpecId && <p className="text-sm text-muted-foreground">Different approved specification version: verify learning alignment explicitly before publishing.</p>}
          <div className="grid min-w-0 gap-2 md:grid-cols-3">{([["opensAt","Opens"],["readinessDueAt","Readiness closes"],["practiceDueAt","Practice closes"]] as const).map(([key,label]) => <label key={key} className="block min-w-0 space-y-1 text-sm">{label}<input type="datetime-local" className={inputClass} value={draft[key]} onChange={(e) => update(target.offeringId, { [key]: e.target.value })} /></label>)}</div>
        </>}
      </div>;
    })}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} disabled={!detail || busy} onChange={(e) => setReviewed(e.target.checked)} /><span>I reviewed the shared lesson, each destination's approved weekly plan and student learning time, and each class deadline. This is formative, not official grading.</span></label>
    {error && <p role="alert" className="break-words text-sm">{error}</p>}
    <Button disabled={!detail || !selected.length || !reviewed || busy} onClick={publish}>{busy ? "Publishing…" : "Publish to " + selected.length + " selected classes"}</Button>
  </div>;
}

function RosterWorkspace({ offeringId, index }: { offeringId: string; index: LearningHubStaffIndex }) {
  const [lessonId, setLessonId] = useState(index.versions[0]?.id ?? "");
  if (!index.versions.length) return <p className="text-sm text-muted-foreground">No interactive lesson is published. Publish a reviewed lesson to see student progress.</p>;
  return <div className="space-y-3"><label className="block space-y-1 text-sm font-medium">Lesson version<select className={inputClass} value={lessonId} onChange={(e) => setLessonId(e.target.value)}>{index.versions.map((v) => <option key={v.id} value={v.id}>Week {index.weeks.find((w) => w.id === v.weekId)?.week} · {v.title} · v{v.version}{v.schedule ? " · Opens " + new Date(v.schedule.opensAt).toLocaleString() : ""}</option>)}</select></label><Roster key={lessonId} offeringId={offeringId} lessonId={lessonId} /></div>;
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
    {data.lesson.schedule && <p className="text-sm text-muted-foreground">Opens {new Date(data.lesson.schedule.opensAt).toLocaleString()} · Readiness closes {new Date(data.lesson.schedule.readinessDueAt).toLocaleString()} · Practice closes {new Date(data.lesson.schedule.practiceDueAt).toLocaleString()}</p>}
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
