"use client";

import { useState } from "react";
import type { PortalCourseDetail } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { makePracticePreview, pilotQuestions, scorePractice } from "@/lib/learning-hub-pilot";

const initial = {
  html: '<main><h1>My first page</h1><p id="message">Try changing this text.</p><button id="hello">Say hello</button></main>',
  css: 'body { font-family: system-ui; padding: 24px; }\nh1 { color: #15755e; }\nbutton { padding: 8px 14px; }',
  js: 'document.querySelector("#hello").addEventListener("click", () => {\n  document.querySelector("#message").textContent = "Hello!";\n});',
};
const phases = ["Before class", "During class", "After class"] as const;

export function PortalLearningHubPilot({ course }: { course: PortalCourseDetail }) {
  const [selected, setSelected] = useState(course.weeks[0]?.id ?? "");
  const [phase, setPhase] = useState<(typeof phases)[number]>("Before class");
  const [code, setCode] = useState(initial);
  const [editor, setEditor] = useState<keyof typeof initial>("html");
  const [preview, setPreview] = useState(() => makePracticePreview(initial.html, initial.css, initial.js));
  const [run, setRun] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => pilotQuestions.map(() => null));
  const [checked, setChecked] = useState(false);
  const [reflection, setReflection] = useState("");
  const week = course.weeks.find((row) => row.id === selected) ?? course.weeks[0];
  const score = scorePractice(answers);
  if (!week) return null;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-semibold">Interactive Learning Hub · Pilot preview</h3>
        <p className="mt-1 text-sm text-muted-foreground">Explore the published weekly plan. The generic web exercises below are optional, ungraded practice, not approved weekly assessment content. Nothing is saved or sent to your lecturer.</p>
      </div>
      <div className="space-y-2">
        <label htmlFor="ilh-week" className="text-sm font-medium">Teaching week</label>
        <select id="ilh-week" value={week.id} onChange={(event) => { setSelected(event.target.value); setReflection(""); }} className="w-full rounded-lg border border-border bg-background p-3 text-sm">
          {course.weeks.map((row) => <option key={row.id} value={row.id}>Week {row.week} · {row.topic || "Topic to be announced"}</option>)}
        </select>
        <div className="rounded-xl bg-muted/40 p-4">
          <h4 className="font-semibold">{week.topic || "Topic to be announced"}</h4>
          {week.cloCodes.length > 0 && <p className="mt-1 text-sm text-muted-foreground">Published CLO references: {week.cloCodes.join(", ")}</p>}
          {week.learningOutcomes.length > 0 ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{week.learningOutcomes.map((outcome, index) => <li key={index}>{outcome}</li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No lesson outcomes published for this week.</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Flipped classroom stages">
        {phases.map((item) => <Button key={item} variant={item === phase ? "default" : "outline"} aria-pressed={item === phase} onClick={() => setPhase(item)}>{item}</Button>)}
      </div>
      {phase === "Before class" && <div className="space-y-4">
        <h4 className="font-semibold">Generic web fundamentals practice</h4>
        <p className="text-sm">HTML structures a page, CSS styles it, and JavaScript responds to interactions. Experiment with the editor, then check your understanding.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-border p-3">
            <div className="mb-2 flex flex-wrap gap-2">{(["html", "css", "js"] as const).map((language) => <Button key={language} size="sm" variant={editor === language ? "default" : "outline"} aria-pressed={editor === language} onClick={() => setEditor(language)}>{language.toUpperCase()}</Button>)}</div>
            <textarea aria-label={editor.toUpperCase() + " editor"} spellCheck={false} value={code[editor]} onChange={(event) => setCode((value) => ({ ...value, [editor]: event.target.value }))} className="min-h-56 w-full rounded-lg border border-border bg-background p-3 font-mono text-sm" />
            <div className="mt-2 flex flex-wrap gap-2"><Button onClick={() => { setPreview(makePracticePreview(code.html, code.css, code.js)); setRun((value) => value + 1); }}>Run code</Button><Button variant="outline" onClick={() => { setCode(initial); setPreview(makePracticePreview(initial.html, initial.css, initial.js)); setRun((value) => value + 1); }}>Reset</Button></div>
          </div>
          <iframe key={run} title="Isolated practice preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} className="min-h-72 w-full rounded-xl border border-border bg-white" />
        </div>
        <h4 className="font-semibold">Five-question self-check</h4>
        {pilotQuestions.map((question, index) => <fieldset key={question.prompt} className="rounded-xl border border-border p-3">
          <legend className="px-1 text-sm font-medium">{index + 1}. {question.prompt}</legend>
          {question.options.map((option, answer) => <label key={option} className="flex items-center gap-2 p-2 text-sm"><input type="radio" name={"practice-" + index} checked={answers[index] === answer} disabled={checked} onChange={() => setAnswers((value) => value.map((current, i) => i === index ? answer : current))} />{option}</label>)}
          {checked && <p className="mt-2 text-sm text-muted-foreground">{answers[index] === question.correct ? "Correct. " : "Review. "}{question.explanation}</p>}
        </fieldset>)}
        <div className="flex flex-wrap items-center gap-3"><Button disabled={score === null || checked} onClick={() => setChecked(true)}>Check answers</Button><Button variant="outline" onClick={() => { setAnswers(pilotQuestions.map(() => null)); setChecked(false); }}>Retry</Button>{checked && <p role="status" className="text-sm font-medium">{score}/5 · Practice only</p>}</div>
      </div>}
      {phase === "During class" && <div className="space-y-2 rounded-xl border border-border p-4">
        <h4 className="font-semibold">Published learning activities</h4>
        {week.activities.length > 0 ? <ul className="list-disc space-y-2 pl-5 text-sm">{week.activities.map((activity, index) => <li key={index}>{activity}</li>)}</ul> : <p className="text-sm text-muted-foreground">No classroom activities are published for this week. Follow your lecturer's instructions.</p>}
        <p className="text-sm text-muted-foreground">Discuss uncertainties and apply the concepts with your lecturer. No attendance record is created here.</p>
      </div>}
      {phase === "After class" && <div className="space-y-3">
        <h4 className="font-semibold">Consolidate and reflect</h4>
        <p className="text-sm text-muted-foreground">Improve your practice code and write a temporary reflection. This preview cannot submit assignments or feedback yet; follow the course's official submission instructions.</p>
        <label htmlFor="ilh-reflection" className="text-sm font-medium">Temporary reflection (not saved)</label>
        <textarea id="ilh-reflection" value={reflection} onChange={(event) => setReflection(event.target.value)} className="min-h-28 w-full rounded-lg border border-border bg-background p-3 text-sm" placeholder="What did I learn? What is unclear?" />
        <Button variant="outline" onClick={() => setPhase("Before class")}>Return to practice</Button>
      </div>}
    </section>
  );
}
