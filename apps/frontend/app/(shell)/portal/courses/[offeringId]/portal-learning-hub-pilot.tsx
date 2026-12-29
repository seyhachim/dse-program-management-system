"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, BookOpen } from "lucide-react";
import type { LearningHubStudentWeek, PortalCourseDetail } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { learningHubIndexHref, learningHubWeekHref, makePracticePreview, resolveLearningHubWeek } from "@/lib/learning-hub-pilot";
import { studentPortalApi } from "@/lib/student-portal";
import { PortalError, PortalLoading, usePortalData } from "../../portal-state";
import { learningHubApi } from "@/lib/learning-hub-api";

const phases = ["Before class", "During class", "After class"] as const;
const failure = (error: unknown) => error instanceof Error ? error.message : "Learning Hub request failed";

const linkClass = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function PortalLearningHubPilot({ course }: { course: PortalCourseDetail }) {
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-semibold">Interactive Learning Hub</h3>
        <p className="mt-1 text-sm text-muted-foreground">Choose a teaching week. Formative readiness and practice do not affect grades, attendance or formal CLO attainment.</p>
      </div>
      <ol className="grid gap-2 sm:grid-cols-2">
        {course.weeks.map((week) => (
          <li key={week.id} className="min-w-0">
            <Link href={learningHubWeekHref(course.offeringId, week.id)} prefetch={false}
              className="flex h-full items-start gap-3 rounded-xl border border-border p-3 hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><BookOpen className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-primary">Week {week.week}</p>
                <h4 className="mt-1 break-words text-sm font-semibold">{week.topic || "Topic to be announced"}</h4>
                {week.cloCodes.length > 0 && <p className="mt-1 break-words text-xs text-muted-foreground">{week.cloCodes.join(" · ")}</p>}
              </div>
              <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function PortalLearningHubWeek({ offeringId, weekId }: { offeringId: string; weekId: string }) {
  // Never accept an arbitrary URL as an API path. Real Prisma IDs and isolated
  // browser fixture IDs both use this character set.
  const load = useCallback(() => {
    if (!/^[A-Za-z0-9_-]+$/.test(offeringId)) return Promise.reject(new Error("Invalid course"));
    return studentPortalApi.course(offeringId);
  }, [offeringId]);
  const { data, loading, error } = usePortalData(load);
  if (loading) return <PortalLoading />;
  if (error || !data || data.offeringId !== offeringId) return <PortalError message={error ?? "Could not load course"} />;

  const resolved = resolveLearningHubWeek(data, weekId, process.env.NEXT_PUBLIC_LEARNING_HUB_PILOT_OFFERING_ID);
  if (!resolved) return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href={learningHubIndexHref(offeringId)} className={linkClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Learning</Link>
      <PortalError message="This weekly lesson is unavailable for your course." />
    </div>
  );

  const { week, previous, next } = resolved;
  return (
    <article className="mx-auto w-full max-w-6xl space-y-4">
      <Link href={learningHubIndexHref(offeringId)} className={linkClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All weeks</Link>
      <header className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <p className="break-words text-sm font-medium text-muted-foreground">{data.code} · {data.title} · Class {data.sectionCode}</p>
        <h2 className="break-words text-2xl font-bold">Week {week.week} · {week.topic || "Topic to be announced"}</h2>
        {week.cloCodes.length > 0 && <p className="break-words text-sm text-muted-foreground">Published week CLO references: {week.cloCodes.join(", ")}</p>}
        {week.learningOutcomes.length > 0 && <div><h3 className="text-sm font-semibold">Learning objectives</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{week.learningOutcomes.map((outcome, i) => <li key={i}>{outcome}</li>)}</ul></div>}
      </header>
      <section aria-label="Interactive Learning Hub" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <p className="text-sm text-muted-foreground">Formative flipped-classroom activities. Readiness and practice do not affect grades, attendance or formal CLO attainment.</p>
        <WeekLoader key={offeringId + ":" + week.id} offeringId={offeringId} weekId={week.id} />
      </section>
      <nav aria-label="Teaching week navigation" className="flex flex-wrap justify-between gap-2">
        {previous ? <Link href={learningHubWeekHref(offeringId, previous.id)} prefetch={false} className={linkClass}><ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous: Week {previous.week}</Link> : <span />}
        {next && <Link href={learningHubWeekHref(offeringId, next.id)} prefetch={false} className={linkClass}>Next: Week {next.week} <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>}
      </nav>
    </article>
  );
}

function WeekLoader({ offeringId, weekId }: { offeringId: string; weekId: string }) {
  const [data, setData] = useState<LearningHubStudentWeek | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    learningHubApi.week(offeringId, weekId).then((result) => { if (live) { setData(result); setError(""); } }).catch((reason: unknown) => { if (live) setError(failure(reason)); });
    return () => { live = false; };
  }, [offeringId, weekId, refresh]);
  if (error) return <div role="alert" className="space-y-2 rounded-lg border border-border p-4"><p className="text-sm">{error}</p><Button variant="outline" onClick={() => { setError(""); setData(null); setRefresh((n) => n + 1); }}>Retry</Button></div>;
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading the published lesson…</p>;
  if (!data.lesson) return <div className="rounded-lg bg-muted/40 p-4 text-sm">No interactive lesson is available for this week yet (not published or not open). Follow the published plan and your lecturer’s instructions.</div>;
  return <PublishedLesson key={data.lesson.id} offeringId={offeringId} data={data} onChange={setData} onReload={() => { setData(null); setRefresh((n) => n + 1); }} />;
}

function PublishedLesson({ offeringId, data, onChange, onReload }: { offeringId: string; data: LearningHubStudentWeek; onChange: (value: LearningHubStudentWeek) => void; onReload: () => void }) {
  const lesson = data.lesson!;
  const content = lesson.content;
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 15000); return () => window.clearInterval(timer); }, []);
  const readinessClosed = Boolean(lesson.schedule && clock >= Date.parse(lesson.schedule.readinessDueAt));
  const practiceClosed = Boolean(lesson.schedule && clock >= Date.parse(lesson.schedule.practiceDueAt));
  const [phase, setPhase] = useState<(typeof phases)[number]>("Before class");
  const [code, setCode] = useState(content.starter);
  const [editor, setEditor] = useState<"html" | "css" | "js">("html");
  const [preview, setPreview] = useState(() => makePracticePreview("<p>Press Run to preview your code.</p>", "", ""));
  const [run, setRun] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => content.questions.map(() => null));
  const [note, setNote] = useState("");
  const [reflection, setReflection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readiness = async () => {
    if (answers.some((x) => x === null) || busy || data.readiness || readinessClosed) return;
    setBusy(true); setError("");
    try { const receipt = await learningHubApi.readiness(offeringId, lesson.id, { answers: answers.map((x) => x!), note }); onChange({ ...data, readiness: receipt }); }
    catch (reason) { setError(failure(reason)); } finally { setBusy(false); }
  };
  const submit = async () => {
    if (busy || data.submission || !data.readiness || !reflection.trim() || practiceClosed) return;
    setBusy(true); setError("");
    try { const receipt = await learningHubApi.submit(offeringId, lesson.id, { ...code, reflection }); onChange({ ...data, submission: receipt }); }
    catch (reason) { setError(failure(reason)); } finally { setBusy(false); }
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-lg font-semibold">{content.title}</h4><p className="text-sm text-muted-foreground">Lesson version {lesson.version}</p></div><Button variant="outline" disabled={busy} onClick={onReload}>Reload saved progress</Button></div>
    {lesson.schedule && <div className="rounded-lg bg-muted/40 p-3 text-sm"><p>Readiness closes: {new Date(lesson.schedule.readinessDueAt).toLocaleString()}</p><p>Practice closes: {new Date(lesson.schedule.practiceDueAt).toLocaleString()}</p><p className="text-xs text-muted-foreground">Times shown in your device time zone. The server enforces deadlines.</p></div>}
    <div className="grid gap-2 sm:grid-cols-3" aria-label="Flipped classroom stages">{phases.map((item) => <Button key={item} variant={item === phase ? "default" : "outline"} aria-pressed={item === phase} disabled={busy} onClick={() => setPhase(item)}>{item}</Button>)}</div>
    {error && <div role="alert" className="rounded-lg border border-border p-3 text-sm">{error} <span className="text-muted-foreground">If the lesson changed, reload saved progress.</span></div>}
    {phase === "Before class" && <div className="space-y-3">
      <h4 className="font-semibold">Prepare</h4><p className="whitespace-pre-wrap break-words text-sm">{content.preparation}</p>
      <h4 className="font-semibold">Readiness check</h4>
      {data.readiness ? <div className="space-y-2 rounded-xl bg-muted/40 p-4"><p role="status" className="font-semibold">Recorded: {data.readiness.score}/5</p><p className="text-sm">Submitted {new Date(data.readiness.submittedAt).toLocaleString()}</p>{content.questions.map((q, i) => <div key={i} className="rounded-lg bg-card p-3 text-sm"><strong>{q.prompt}</strong><p>{data.readiness!.results[i]?.correct ? "Correct" : "Review"}: {data.readiness!.results[i]?.explanation}</p></div>)}<p className="text-sm">Question: {data.readiness.note || "None"}</p></div> : <>
        {content.questions.map((q, i) => <fieldset key={i} className="rounded-xl border border-border p-3"><legend className="px-1 text-sm font-medium">{i + 1}. {q.prompt}</legend>{q.options.map((opt, j) => <label key={j} className="flex items-center gap-2 p-2 text-sm"><input type="radio" name={"readiness-" + i} checked={answers[i] === j} disabled={busy} onChange={() => setAnswers((old) => old.map((a, idx) => idx === i ? j : a))} />{opt}</label>)}</fieldset>)}
        <label htmlFor="ilh-note" className="text-sm font-medium">Question or difficulty (optional)</label><textarea id="ilh-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} className="min-h-24 w-full rounded-lg border border-border bg-background p-3 text-sm" />
        <p className="text-sm text-muted-foreground">One recorded readiness response per lesson version. Review your answers before submitting.</p>{readinessClosed && <p role="status" className="text-sm">The readiness window has closed.</p>}<Button disabled={busy || readinessClosed || answers.some((x) => x === null)} onClick={readiness}>{busy ? "Saving…" : "Submit readiness"}</Button>
      </>}
    </div>}
    {phase === "During class" && <div className="space-y-2 rounded-xl border border-border p-4"><h4 className="font-semibold">Apply and collaborate</h4><p className="whitespace-pre-wrap break-words text-sm">{content.inClass}</p><p className="text-sm text-muted-foreground">Use the practice editor below to work on the challenge; this does not record attendance.</p></div>}
    {phase === "After class" && <div className="space-y-3"><h4 className="font-semibold">Consolidate and submit</h4><p className="whitespace-pre-wrap break-words text-sm">{content.task}</p>
      {data.submission ? <div className="rounded-xl border border-border p-4"><p role="status" className="font-semibold">Practice submitted</p><p className="text-sm">{new Date(data.submission.submittedAt).toLocaleString()}</p><p className="mt-2 text-sm whitespace-pre-wrap break-words">Lecturer feedback: {data.submission.feedback ?? "Not yet provided"}</p></div> : <>
        <p className="text-sm text-muted-foreground">Your current HTML, CSS and JavaScript will be included. Save your final version once; the lecturer can review it as text.</p>
        <label htmlFor="ilh-reflection" className="text-sm font-medium">Reflection</label><textarea id="ilh-reflection" maxLength={2000} value={reflection} onChange={(e) => setReflection(e.target.value)} className="min-h-28 w-full rounded-lg border border-border bg-background p-3 text-sm" />
        {!data.readiness && <p className="text-sm text-muted-foreground">Complete readiness for this lesson version before submitting practice.</p>}
        {practiceClosed && <p role="status" className="text-sm">The practice window has closed.</p>}<Button disabled={busy || practiceClosed || !data.readiness || !reflection.trim() || !code.html.trim()} onClick={submit}>{busy ? "Saving…" : "Submit final practice"}</Button>
      </>}
    </div>}
    <div className="space-y-2 rounded-xl border border-border p-3"><h4 className="font-semibold">Practice playground</h4><p className="text-sm whitespace-pre-wrap break-words">{content.task}</p>
      <div className="grid gap-3 lg:grid-cols-2"><div className="min-w-0">
        <div className="mb-2 flex flex-wrap gap-2">{(["html", "css", "js"] as const).map((language) => <Button key={language} size="sm" variant={editor === language ? "default" : "outline"} aria-pressed={editor === language} onClick={() => setEditor(language)}>{language.toUpperCase()}</Button>)}</div>
        <textarea aria-label={editor.toUpperCase() + " editor"} maxLength={12000} spellCheck={false} value={code[editor]} onChange={(event) => setCode((old) => ({ ...old, [editor]: event.target.value }))} className="min-h-56 w-full rounded-lg border border-border bg-background p-3 font-mono text-sm" />
        <div className="mt-2 flex gap-2"><Button onClick={() => { setPreview(makePracticePreview(code.html, code.css, code.js)); setRun((n) => n + 1); }}>Run code</Button><Button variant="outline" onClick={() => { setCode(content.starter); setPreview(makePracticePreview(content.starter.html, content.starter.css, content.starter.js)); setRun((n) => n + 1); }}>Reset</Button></div>
      </div><iframe key={run} title="Isolated practice preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} className="min-h-72 w-full rounded-xl border border-border bg-white" /></div>
      <p className="text-sm text-muted-foreground">Editor changes are temporary until you submit practice. Do not enter secrets or personal information.</p>
    </div>
  </div>;
}
