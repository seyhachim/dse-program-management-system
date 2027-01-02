"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Code2, ClipboardCheck, FlaskConical, CheckCircle2, ChevronRight, ChevronLeft, CalendarClock } from "lucide-react";
import type { LearningHubStudentWeek, LearningHubStudentContent } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { learningHubApi } from "@/lib/learning-hub-api";
import { LessonMarkdown } from "@/components/lesson-markdown";
import { lessonConceptPages } from "@/lib/lesson-markdown";
import { lessonPracticeChecks, lessonStageText, makePracticePreview } from "@/lib/learning-hub-pilot";

const stages = [
  { id: "read", label: "Learn", description: "Understand", icon: BookOpen, color: "text-sky-800 dark:text-sky-300", selected: "border-sky-500 bg-sky-100 dark:bg-sky-950", bar: "bg-sky-500" },
  { id: "try", label: "Try", description: "Experiment", icon: Code2, color: "text-violet-800 dark:text-violet-300", selected: "border-violet-500 bg-violet-100 dark:bg-violet-950", bar: "bg-violet-500" },
  { id: "quiz", label: "Quiz", description: "Check understanding", icon: ClipboardCheck, color: "text-amber-900 dark:text-amber-300", selected: "border-amber-500 bg-amber-100 dark:bg-amber-950", bar: "bg-amber-500" },
  { id: "test", label: "Lab", description: "Apply and verify", icon: FlaskConical, color: "text-emerald-800 dark:text-emerald-300", selected: "border-emerald-500 bg-emerald-100 dark:bg-emerald-950", bar: "bg-emerald-500" },
] as const;
type Stage = (typeof stages)[number]["id"];
type Code = LearningHubStudentContent["starter"];
const failure = (error: unknown) => error instanceof Error ? error.message : "Learning Hub request failed";
const textareaClass = "min-h-24 w-full rounded-lg border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const panelClass = "min-w-0 space-y-4 rounded-2xl border border-border bg-card p-3 sm:p-5";

function Playground({ code, starter, onChange }: { code: Code; starter: Code; onChange: (value: Code) => void }) {
  const [editor, setEditor] = useState<keyof Code>("html");
  const [preview, setPreview] = useState(() => makePracticePreview("<p>Press Run code to view your example.</p>", "", ""));
  const [run, setRun] = useState(0);
  const render = (value: Code) => {
    setPreview(makePracticePreview(value.html, value.css, value.js));
    setRun(n => n + 1);
  };
  return <section aria-label="Practice playground" className={panelClass}>
    <div>
      <h4 className="font-semibold">Practice playground</h4>
      <p className="mt-1 text-sm text-muted-foreground">Edit the code, run it and observe what changes.</p>
    </div>
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-2" aria-label="File editor">
          {(["html","css","js"] as const).map(language => <Button key={language} size="sm" variant={editor === language ? "default" : "outline"} aria-pressed={editor === language} onClick={() => setEditor(language)}>{language.toUpperCase()}</Button>)}
        </div>
        <textarea aria-label={editor.toUpperCase() + " editor"} maxLength={12000} spellCheck={false} value={code[editor]} onChange={e => onChange({ ...code, [editor]: e.target.value })} className="min-h-56 sm:min-h-80 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-sm leading-6 text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"/>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => render(code)}>Run code</Button>
          <Button variant="outline" onClick={() => { onChange(starter); render(starter); }}>Reset code</Button>
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium"><span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true"/>Live preview</p>
        <iframe key={run} title="Isolated practice preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} className="min-h-80 sm:min-h-96 w-full rounded-lg border border-border bg-white"/>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">Code runs in an isolated preview. Changes are temporary until the final challenge is submitted. Do not enter secrets or personal information.</p>
  </section>;
}

export function SelfPacedLesson({ offeringId, data, onChange, onReload }: { offeringId: string; data: LearningHubStudentWeek; onChange: (value: LearningHubStudentWeek) => void; onReload: () => void }) {
  const lesson = data.lesson!;
  const content = lesson.content;
  const [stage, setStage] = useState<Stage>("read");
  const activityRef = useRef<HTMLDivElement>(null);
  const [readingIndex, setReadingIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 15000); return () => window.clearInterval(timer); }, []);
  const quizClosed = Boolean(lesson.schedule && clock >= Date.parse(lesson.schedule.readinessDueAt));
  const practiceClosed = Boolean(lesson.schedule && clock >= Date.parse(lesson.schedule.practiceDueAt));
  const readings = content.reading ?? [];
  const legacyPages = useMemo(() => content.reading?.length ? [] : lessonConceptPages(lessonStageText(content.preparation)), [content.reading, content.preparation]);
  const readingCount = readings.length || legacyPages.length;
  const checks = lessonPracticeChecks(content);
  const examples = content.examples ?? [];
  const [exampleIndex, setExampleIndex] = useState(0);
  const [exampleDrafts, setExampleDrafts] = useState<Code[]>(() => examples.map(e => e.starter));
  const [challenge, setChallenge] = useState<Code>(content.starter);
  const [checked, setChecked] = useState<number[]>([]);
  const [readDone, setReadDone] = useState(false);
  const [tryDone, setTryDone] = useState(false);
  const [answers, setAnswers] = useState<(number | null)[]>(() => content.questions.map(() => null));
  const [note, setNote] = useState("");
  const [reflection, setReflection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const example = examples[exampleIndex];
  const exampleCode = exampleDrafts[exampleIndex];
  const moveToActivity = () => requestAnimationFrame(() => {
    activityRef.current?.scrollIntoView({ block: "start" });
    activityRef.current?.focus({ preventScroll: true });
  });
  const go = (next: Stage) => { if (!busy) { setStage(next); moveToActivity(); } };
  const goReading = (index: number) => { setReadingIndex(index); moveToActivity(); };
  const goQuestion = (index: number) => { setQuestionIndex(index); moveToActivity(); };
  const quiz = async () => {
    if (answers.some(x => x === null) || busy || data.readiness || quizClosed) return;
    setBusy(true); setError("");
    try { const receipt = await learningHubApi.readiness(offeringId, lesson.id, { answers: answers.map(x => x!), note }); onChange({ ...data, readiness: receipt }); }
    catch (reason) { setError(failure(reason)); } finally { setBusy(false); }
  };
  const submit = async () => {
    if (busy || data.submission || !data.readiness || !reflection.trim() || !challenge.html.trim() || practiceClosed) return;
    setBusy(true); setError("");
    try { const receipt = await learningHubApi.submit(offeringId, lesson.id, { ...challenge, reflection }); onChange({ ...data, submission: receipt }); }
    catch (reason) { setError(failure(reason)); } finally { setBusy(false); }
  };
  const status = (id: Stage) => id === "read" && readDone ? "Read this session" : id === "try" && tryDone ? "Tried this session" : id === "quiz" && data.readiness ? "Saved quiz " + data.readiness.score + "/5" : id === "test" && data.submission ? "Submission saved" : null;
  const completedCount = Number(readDone) + Number(tryDone) + Number(Boolean(data.readiness)) + Number(Boolean(data.submission));
  return <div className="min-w-0 space-y-4">
    <header className="space-y-4 rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 via-card to-violet-50 p-4 dark:border-sky-900 dark:from-sky-950/60 dark:via-card dark:to-violet-950/40 sm:p-6">
      <div className="min-w-0"><p className="text-xs font-semibold text-sky-800 dark:text-sky-300">Self-paced learning · Lesson version {lesson.version}</p><h3 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">{content.title}</h3></div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <p className="text-sm font-semibold">{completedCount} of 4 activities completed</p>
          <p className="text-xs text-muted-foreground">Learn and Try are session-only</p>
        </div>
        <div role="progressbar" aria-label="Lesson activity progress" aria-valuenow={completedCount} aria-valuemin={0} aria-valuemax={4} className="grid grid-cols-4 gap-1.5">
          {stages.map(item => <span key={item.id} className={"h-2 rounded-full " + (status(item.id) ? item.bar : "bg-slate-300 dark:bg-slate-700")} />)}
        </div>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {lesson.schedule && <details className="min-w-0 text-xs text-muted-foreground">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-medium"><CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true"/>Deadlines{quizClosed || practiceClosed ? " · Window closed" : ""}<ChevronRight className="h-3 w-3" aria-hidden="true"/></summary>
          <div className="space-y-1 pb-2"><p>Quiz closes: {new Date(lesson.schedule.readinessDueAt).toLocaleString()}</p><p>Practice closes: {new Date(lesson.schedule.practiceDueAt).toLocaleString()}</p><p>Device time zone</p></div>
        </details>}
        <Button variant="outline" size="sm" disabled={busy} onClick={onReload}>Reload saved progress</Button>
      </div>
    </header>
    <nav aria-label="Lesson sections" className="sticky top-0 z-10 grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-background p-1.5 shadow-sm sm:gap-2 sm:p-2">
      {stages.map(item => {
        const Icon = item.icon;
        const completed = status(item.id);
        return <button type="button" key={item.id} aria-pressed={stage === item.id} disabled={busy} onClick={() => go(item.id)}
          className={"relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-20 sm:p-3 " + item.color + " " + (stage === item.id ? item.selected : "border-transparent bg-card hover:border-border hover:bg-muted/40")}>
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true"/>{completed && <CheckCircle2 className="absolute right-1 top-1 h-3.5 w-3.5 shrink-0" aria-hidden="true"/>}
          <span className="block text-sm font-semibold">{item.label}</span><span className="sr-only sm:not-sr-only sm:block sm:break-words sm:text-xs">{completed ?? item.description}</span>
        </button>;
      })}
    </nav>
    {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">{error} <span>Reload if the lesson has changed.</span></div>}
    <div ref={activityRef} tabIndex={-1} className="min-w-0 scroll-mt-24 sm:scroll-mt-32 focus:outline-none">
    {stage === "read" && <section aria-label="Read" className="mx-auto w-full max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-lg font-bold text-sky-800 dark:text-sky-300">Learn the concepts</h4>
        {readingCount > 1 && <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-900 dark:bg-sky-950 dark:text-sky-200">Reading {readingIndex + 1} of {readingCount}</span>}
      </div>
      {readingCount > 1 && <div className="flex min-w-0 flex-wrap gap-2" aria-label="Reading cards">
        {Array.from({ length: readingCount }, (_, i) => <button type="button" key={i} aria-label={"Reading " + (i + 1) + (readings[i] ? ": " + readings[i]?.title : "")} aria-pressed={readingIndex === i} onClick={() => goReading(i)} className={"min-h-10 min-w-10 rounded-lg border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring " + (readingIndex === i ? stages[0].selected : "border-border bg-card hover:bg-muted")}>{i + 1}</button>)}
      </div>}
      {readings.length ? <article className={panelClass}>
        <h5 className="text-xl font-semibold text-sky-800 dark:text-sky-300">{readings[readingIndex]?.title}</h5><LessonMarkdown source={readings[readingIndex]?.text ?? ""} allowYouTube/>
      </article> : <article className={panelClass}><LessonMarkdown blocks={legacyPages[readingIndex] ?? []}/></article>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {readingIndex > 0 ? <Button variant="outline" onClick={() => goReading(readingIndex - 1)}><ChevronLeft className="h-4 w-4"/> Previous reading</Button> : <span/>}
        {readingIndex + 1 < readingCount ? <Button onClick={() => goReading(readingIndex + 1)}>Next reading <ChevronRight className="h-4 w-4"/></Button> : <Button onClick={() => { setReadDone(true); go("try"); }}>Continue to Try <ChevronRight className="h-4 w-4"/></Button>}
      </div>
    </section>}
    {stage === "try" && <section aria-label="Try" className="space-y-3">
      <h4 className="text-lg font-bold text-violet-800 dark:text-violet-300">Try an example</h4>
      {examples.length > 0 && <div className="space-y-2">
        <label htmlFor="ilh-example" className="text-sm font-medium">Choose an example</label>
        <select id="ilh-example" value={exampleIndex} onChange={e => setExampleIndex(Number(e.target.value))} className="w-full rounded-lg border border-border bg-background p-3 text-sm">
          {examples.map((item, i) => <option key={i} value={i}>{i+1}. {item.title}</option>)}
        </select>
      </div>}
      {example && exampleCode ? <><article className={panelClass}><h5 className="font-semibold">{example.title}</h5><LessonMarkdown source={example.explanation}/></article>
        <Playground key={"example-" + exampleIndex} code={exampleCode} starter={example.starter} onChange={value => setExampleDrafts(old => old.map((c, i) => i === exampleIndex ? value : c))}/>
        <p className="text-xs text-muted-foreground">Example edits are separate from your final challenge.</p></>
        : <Playground code={challenge} starter={content.starter} onChange={setChallenge}/>}
      <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Guided practice instructions</summary><div className="mt-3"><LessonMarkdown source={lessonStageText(content.inClass)}/></div></details>
      <div className="flex justify-end"><Button onClick={() => { setTryDone(true); go("quiz"); }}>Continue to Quiz <ChevronRight className="h-4 w-4"/></Button></div>
    </section>}
    {stage === "test" && <section aria-label="Lab" className="space-y-3">
      <article className={panelClass}><h4 className="text-lg font-bold text-emerald-800 dark:text-emerald-300">Independent coding challenge</h4><LessonMarkdown source={lessonStageText(content.task)}/></article>
      <Playground code={challenge} starter={content.starter} onChange={setChallenge}/>
      {checks.length > 0 && <div className={panelClass}><h4 className="font-semibold">Self-check your results</h4><p className="text-xs text-muted-foreground">Manual checklist for this session, not an automated grade. Run your code and verify each result.</p>
        {checks.map((check, i) => <label key={i} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked.includes(i)} onChange={e => setChecked(old => e.target.checked ? [...old, i] : old.filter(n => n !== i))} className="mt-1"/><span className="break-words">{check}</span></label>)}
        <p role="status" className="text-sm">{checked.length} of {checks.length} checks marked</p></div>}
      {data.submission ? <div className={panelClass}><p role="status" className="font-semibold">Practice submitted</p><p className="text-sm">{new Date(data.submission.submittedAt).toLocaleString()}</p><p className="whitespace-pre-wrap break-words text-sm">Lecturer feedback: {data.submission.feedback ?? "Not yet provided"}</p></div>
        : <div className={panelClass}><h4 className="font-semibold">Reflect and submit</h4><label htmlFor="ilh-reflection" className="text-sm font-medium">Reflection</label><textarea id="ilh-reflection" maxLength={2000} value={reflection} onChange={e => setReflection(e.target.value)} className={textareaClass}/>
          {!data.readiness && <div className="space-y-2"><p className="text-sm text-muted-foreground">You can test your code now. Complete the quiz before saving the final practice, as required by the existing formative workflow.</p><Button variant="outline" onClick={() => go("quiz")}>Go to Quiz</Button></div>}
          {practiceClosed && <p role="status" className="text-sm">The practice window has closed.</p>}
          <Button disabled={busy || practiceClosed || !data.readiness || !reflection.trim() || !challenge.html.trim()} onClick={submit}>{busy ? "Saving…" : "Submit final practice"}</Button>
          <p className="text-xs text-muted-foreground">One submission per lesson version; your current challenge code and reflection will be saved.</p>
        </div>}
    </section>}
    {stage === "quiz" && <section aria-label="Quiz" className="space-y-3">
      <h4 className="text-lg font-bold text-amber-900 dark:text-amber-300">Check your understanding</h4>
      {data.readiness ? <div className={panelClass}><p role="status" className="text-xl font-semibold">Recorded: {data.readiness.score}/5</p><p className="text-xs text-muted-foreground">Submitted {new Date(data.readiness.submittedAt).toLocaleString()}</p>
        {content.questions.map((q, i) => <article key={i} className="rounded-lg bg-muted/40 p-3 text-sm"><h5 className="font-semibold">{q.prompt}</h5><p className="mt-2">{data.readiness!.results[i]?.correct ? "Correct" : "Review"}: {data.readiness!.results[i]?.explanation}</p></article>)}<p className="text-sm">Question: {data.readiness.note || "None"}</p><Button onClick={() => go("test")}>Continue to Lab</Button></div>
      : <><p className="text-sm text-muted-foreground">Answer all five questions. Feedback appears after submission. This quiz is formative only.</p>
        <div className="flex flex-wrap gap-2" aria-label="Quiz questions">
          {content.questions.map((_, i) => <button type="button" key={i} aria-label={"Question " + (i + 1) + (answers[i] === null ? ", unanswered" : ", answered")} aria-pressed={questionIndex === i} disabled={busy} onClick={() => goQuestion(i)} className={"min-h-10 min-w-10 rounded-lg border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring " + (questionIndex === i ? "border-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100" : answers[i] !== null ? "border-emerald-500 text-emerald-800 dark:text-emerald-300" : "border-border bg-card")}>{i + 1}{answers[i] !== null && <span aria-hidden="true"> ✓</span>}</button>)}
        </div>
        {content.questions.map((q, i) => questionIndex === i && <fieldset key={i} className="min-w-0 space-y-3 rounded-2xl border border-amber-200 bg-card p-3 dark:border-amber-900 sm:p-5"><legend className="px-1 text-sm font-semibold">Question {i + 1} of {content.questions.length}</legend><p className="break-words text-base font-semibold">{q.prompt}</p>{q.options.map((opt, j) => <label key={j} className={"flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm " + (answers[i] === j ? "border-amber-500 bg-amber-50 dark:bg-amber-950/50" : "border-border hover:bg-muted/40")}><input type="radio" name={"readiness-" + i} checked={answers[i] === j} disabled={busy} onChange={() => setAnswers(old => old.map((a, idx) => idx === i ? j : a))} className="mt-1 accent-amber-600"/><span className="min-w-0 break-words">{opt}</span></label>)}</fieldset>)}
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" disabled={busy || questionIndex === 0} onClick={() => goQuestion(questionIndex - 1)}><ChevronLeft className="h-4 w-4"/> Previous question</Button>
          <Button variant="outline" disabled={busy || questionIndex + 1 === content.questions.length} onClick={() => goQuestion(questionIndex + 1)}>Next question <ChevronRight className="h-4 w-4"/></Button>
        </div>
        <label htmlFor="ilh-note" className="text-sm font-medium">Question or difficulty (optional)</label><textarea id="ilh-note" value={note} maxLength={1000} onChange={e => setNote(e.target.value)} className={textareaClass}/>
        <p className="text-sm text-muted-foreground">{answers.filter(a => a !== null).length}/5 answered. One recorded quiz attempt per lesson version.</p>{quizClosed && <p role="status" className="text-sm">The quiz window has closed.</p>}<Button disabled={busy || quizClosed || answers.some(x => x === null)} onClick={quiz}>{busy ? "Saving…" : "Submit quiz"}</Button>
      </>}
    </section>}
    </div>
  </div>;
}
