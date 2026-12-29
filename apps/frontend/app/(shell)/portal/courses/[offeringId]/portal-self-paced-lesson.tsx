"use client";

import { useEffect, useState } from "react";
import { BookOpen, Code2, ClipboardCheck, FlaskConical, CheckCircle2, ChevronRight } from "lucide-react";
import type { LearningHubStudentWeek, LearningHubStudentContent } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { learningHubApi } from "@/lib/learning-hub-api";
import { lessonReadingBlocks, lessonPracticeChecks, lessonStageText, makePracticePreview } from "@/lib/learning-hub-pilot";

const stages = [
  { id: "read", label: "Read", description: "Understand", icon: BookOpen },
  { id: "try", label: "Try", description: "Experiment", icon: Code2 },
  { id: "test", label: "Test", description: "Apply and verify", icon: FlaskConical },
  { id: "quiz", label: "Quiz", description: "Check understanding", icon: ClipboardCheck },
] as const;
type Stage = (typeof stages)[number]["id"];
type Code = LearningHubStudentContent["starter"];
const failure = (error: unknown) => error instanceof Error ? error.message : "Learning Hub request failed";
const textareaClass = "min-h-24 w-full rounded-lg border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const panelClass = "min-w-0 space-y-4 rounded-xl border border-border p-4 sm:p-5";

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
        <textarea aria-label={editor.toUpperCase() + " editor"} maxLength={12000} spellCheck={false} value={code[editor]} onChange={e => onChange({ ...code, [editor]: e.target.value })} className="min-h-72 sm:min-h-80 w-full min-w-0 rounded-lg border border-border bg-background p-3 font-mono text-sm"/>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => render(code)}>Run code</Button>
          <Button variant="outline" onClick={() => { onChange(starter); render(starter); }}>Reset code</Button>
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        <p className="text-sm font-medium">Live preview</p>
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
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 15000); return () => window.clearInterval(timer); }, []);
  const quizClosed = Boolean(lesson.schedule && clock >= Date.parse(lesson.schedule.readinessDueAt));
  const practiceClosed = Boolean(lesson.schedule && clock >= Date.parse(lesson.schedule.practiceDueAt));
  const readings = lessonReadingBlocks(content);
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
  const go = (next: Stage) => { if (!busy) setStage(next); };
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
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="break-words text-xl font-bold tracking-tight sm:text-2xl">{content.title}</h3><p className="mt-1 text-xs text-muted-foreground">Lesson version {lesson.version} · Self-paced learning</p></div>
      <Button variant="outline" disabled={busy} onClick={onReload}>Reload saved progress</Button>
    </div>
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <p className="text-sm font-medium">{completedCount} of 4 activities completed</p>
        <p className="text-xs text-muted-foreground">Read and Try are session-only</p>
      </div>
      <progress aria-label="Lesson activity progress" value={completedCount} max={4} className="block h-2 w-full overflow-hidden rounded-full accent-primary" />
    </div>
    <nav aria-label="Lesson sections" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {stages.map(item => {
        const Icon = item.icon;
        const completed = status(item.id);
        return <button type="button" key={item.id} aria-pressed={stage === item.id} disabled={busy} onClick={() => go(item.id)}
          className={"min-w-0 space-y-1 rounded-xl border p-3 sm:p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " + (stage === item.id ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-muted/40")}>
          <span className="flex items-center justify-between gap-1"><Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true"/>{completed && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true"/>}</span>
          <span className="block font-semibold">{item.label}</span><span className="block break-words text-xs text-muted-foreground">{completed ?? item.description}</span>
        </button>;
      })}
    </nav>
    {lesson.schedule && <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
      <span>Quiz closes: {new Date(lesson.schedule.readinessDueAt).toLocaleString()}</span><span>Practice closes: {new Date(lesson.schedule.practiceDueAt).toLocaleString()}</span><span>Device time zone</span>
    </div>}
    {error && <div role="alert" className="rounded-lg border border-border p-3 text-sm">{error} <span className="text-muted-foreground">Reload if the lesson has changed.</span></div>}
    {stage === "read" && <section aria-label="Read" className="mx-auto w-full max-w-4xl space-y-5">
      <h4 className="text-lg font-semibold">Learn the concepts</h4>
      {readings.map((block, i) => <article key={i} className="space-y-2 border-b border-border pb-5">
        <h5 className="text-base font-semibold text-primary sm:text-lg">{block.title}</h5><p className="whitespace-pre-wrap break-words text-base leading-8">{block.text}</p>
      </article>)}
      <div className="flex justify-end"><Button onClick={() => { setReadDone(true); go("try"); }}>Continue to Try <ChevronRight className="h-4 w-4"/></Button></div>
    </section>}
    {stage === "try" && <section aria-label="Try" className="space-y-3">
      <h4 className="text-lg font-semibold">Try an example</h4>
      {examples.length > 0 && <div className="space-y-2">
        <label htmlFor="ilh-example" className="text-sm font-medium">Choose an example</label>
        <select id="ilh-example" value={exampleIndex} onChange={e => setExampleIndex(Number(e.target.value))} className="w-full rounded-lg border border-border bg-background p-3 text-sm">
          {examples.map((item, i) => <option key={i} value={i}>{i+1}. {item.title}</option>)}
        </select>
      </div>}
      {example && exampleCode ? <><article className={panelClass}><h5 className="font-semibold">{example.title}</h5><p className="whitespace-pre-wrap break-words text-sm leading-7">{example.explanation}</p></article>
        <Playground key={"example-" + exampleIndex} code={exampleCode} starter={example.starter} onChange={value => setExampleDrafts(old => old.map((c, i) => i === exampleIndex ? value : c))}/>
        <p className="text-xs text-muted-foreground">Example edits are separate from your final challenge.</p></>
        : <Playground code={challenge} starter={content.starter} onChange={setChallenge}/>}
      <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Guided practice instructions</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7">{lessonStageText(content.inClass)}</p></details>
      <div className="flex justify-end"><Button onClick={() => { setTryDone(true); go("test"); }}>Continue to Test <ChevronRight className="h-4 w-4"/></Button></div>
    </section>}
    {stage === "test" && <section aria-label="Test" className="space-y-3">
      <article className={panelClass}><h4 className="text-lg font-semibold">Independent coding challenge</h4><p className="whitespace-pre-wrap break-words text-sm leading-7">{lessonStageText(content.task)}</p></article>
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
      <h4 className="text-lg font-semibold">Check your understanding</h4>
      {data.readiness ? <div className={panelClass}><p role="status" className="text-xl font-semibold">Recorded: {data.readiness.score}/5</p><p className="text-xs text-muted-foreground">Submitted {new Date(data.readiness.submittedAt).toLocaleString()}</p>
        {content.questions.map((q, i) => <article key={i} className="rounded-lg bg-muted/40 p-3 text-sm"><h5 className="font-semibold">{q.prompt}</h5><p className="mt-2">{data.readiness!.results[i]?.correct ? "Correct" : "Review"}: {data.readiness!.results[i]?.explanation}</p></article>)}<p className="text-sm">Question: {data.readiness.note || "None"}</p><Button onClick={() => go("test")}>Return to Test</Button></div>
      : <><p className="text-sm text-muted-foreground">Answer all five questions. Feedback appears after submission. This quiz is formative only.</p>
        {content.questions.map((q, i) => <fieldset key={i} className="min-w-0 space-y-2 rounded-xl border border-border p-3"><legend className="px-1 text-sm font-medium">{i + 1}. {q.prompt}</legend>{q.options.map((opt, j) => <label key={j} className={"flex items-start gap-2 rounded-lg border p-3 text-sm " + (answers[i] === j ? "border-primary bg-primary/10" : "border-border")}><input type="radio" name={"readiness-" + i} checked={answers[i] === j} disabled={busy} onChange={() => setAnswers(old => old.map((a, idx) => idx === i ? j : a))} className="mt-1"/><span className="min-w-0 break-words">{opt}</span></label>)}</fieldset>)}
        <label htmlFor="ilh-note" className="text-sm font-medium">Question or difficulty (optional)</label><textarea id="ilh-note" value={note} maxLength={1000} onChange={e => setNote(e.target.value)} className={textareaClass}/>
        <p className="text-sm text-muted-foreground">{answers.filter(a => a !== null).length}/5 answered. One recorded quiz attempt per lesson version.</p>{quizClosed && <p role="status" className="text-sm">The quiz window has closed.</p>}<Button disabled={busy || quizClosed || answers.some(x => x === null)} onClick={quiz}>{busy ? "Saving…" : "Submit quiz"}</Button>
      </>}
    </section>}
  </div>;
}
