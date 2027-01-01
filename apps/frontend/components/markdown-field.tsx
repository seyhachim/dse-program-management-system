"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@dse-pms/ui";
import { LessonMarkdown } from "./lesson-markdown";

const tools = [
  { name: "H1", before: "\n# ", after: "\n", placeholder: "Heading" },
  { name: "H2", before: "\n## ", after: "\n", placeholder: "Subheading" },
  { name: "H3", before: "\n### ", after: "\n", placeholder: "Topic" },
  { name: "Bold", before: "**", after: "**", placeholder: "Important text" },
  { name: "Italic", before: "*", after: "*", placeholder: "Emphasis" },
  { name: "Highlight", before: "==", after: "==", placeholder: "Key concept" },
  { name: "Inline code", before: "`", after: "`", placeholder: "querySelector()" },
  { name: "Code block", before: "\n```javascript\n", after: "\n```\n", placeholder: "// Your code" },
  { name: "List", before: "\n- ", after: "\n", placeholder: "List item" },
  { name: "Tip", before: "\n> [!TIP]\n> ", after: "\n", placeholder: "Remember this" },
  { name: "Note", before: "\n> [!NOTE]\n> ", after: "\n", placeholder: "Key information" },
  { name: "Warning", before: "\n> [!WARNING]\n> ", after: "\n", placeholder: "Avoid this mistake" },
  { name: "Khmer", before: "\n> [!KHMER]\n> ", after: "\n", placeholder: "ការពន្យល់" },
  { name: "Flow diagram", before: "\n```flow\n", after: "\n```\n", placeholder: "Input -> Process -> Output" },
  { name: "Table", before: "\n| Topic | Explanation |\n| --- | --- |\n| ", after: " | Example |\n", placeholder: "Concept" },
  { name: "Link", before: "[", after: "](https://example.com)\n", placeholder: "Resource title" },
] as const;

export function MarkdownField({ label, value, onChange, maxLength }: { label: string; value: string; onChange: (text: string) => void; maxLength: number }) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"edit" | "split" | "preview">("edit");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const insert = (tool: typeof tools[number]) => {
    const input = area.current;
    const start = input?.selectionStart ?? value.length, end = input?.selectionEnd ?? start;
    const selected = value.slice(start,end) || tool.placeholder;
    const replacement = tool.before + selected + tool.after;
    const next = value.slice(0,start) + replacement + value.slice(end);
    if (next.length > maxLength) { setMessage("This field has reached its character limit."); return; }
    setMessage(""); onChange(next);
    requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + tool.before.length, start + tool.before.length + selected.length); });
  };
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(""); setPending(null);
    if (!/\.(md|markdown|txt)$/i.test(file.name) || file.size > maxLength * 4 + 3) { setMessage("Choose a Markdown or text file within this field's character limit."); return; }
    try {
      const next = (await file.text()).replace(/^\uFEFF/, "");
      if (next.length > maxLength || !next.trim()) { setMessage("The file is empty or exceeds the character limit."); return; }
      if (value.trim()) setPending(next);
      else { onChange(next); setMessage("Markdown imported into the draft."); }
    } catch { setMessage("Could not read the Markdown file."); }
  };
  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([value], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = label.toLowerCase().replace(/[^a-z0-9]+/g,"-") + ".md"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div role="group" aria-label={label + " editor"} className="min-w-0 space-y-2 rounded-xl border border-border bg-background p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="sm" variant={mode === "edit" ? "default" : "outline"} aria-pressed={mode === "edit"} onClick={() => setMode("edit")}>Edit</Button>
        <Button type="button" size="sm" variant={mode === "split" ? "default" : "outline"} aria-pressed={mode === "split"} onClick={() => setMode("split")}>Split</Button>
        <Button type="button" size="sm" variant={mode === "preview" ? "default" : "outline"} aria-pressed={mode === "preview"} onClick={() => setMode("preview")}>Preview</Button>
      </div>
    </div>
    {mode !== "preview" && <div className="flex flex-wrap gap-1" aria-label={label + " formatting"}>
      {tools.map(tool => <Button key={tool.name} type="button" size="sm" variant="outline" aria-label={label + ": " + tool.name} onClick={() => insert(tool)}>{tool.name}</Button>)}
    </div>}
    <div className={"grid min-w-0 gap-3 " + (mode === "split" ? "xl:grid-cols-2" : "grid-cols-1")}>
      {mode !== "preview" && <textarea id={id} ref={area} value={value} onChange={e => { setMessage(""); onChange(e.target.value); }} maxLength={maxLength} className="min-h-40 w-full min-w-0 rounded-lg border border-border bg-background p-3 font-mono text-sm leading-6" />}
      {mode !== "edit" && <div role="region" aria-label={label + " preview"} className="min-h-32 min-w-0 rounded-xl border border-sky-200 bg-card p-3 dark:border-sky-900 sm:p-5">{value.trim() ? <LessonMarkdown source={value}/> : <p className="text-sm text-muted-foreground">No content yet.</p>}</div>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1">
        <input type="file" ref={fileInput} accept=".md,.markdown,.txt" aria-label={label + " Markdown file"} className="sr-only" tabIndex={-1} onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }}/>
        <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()}>Import .md</Button>
        <Button type="button" size="sm" variant="outline" disabled={!value.trim()} onClick={exportFile}>Export .md</Button>
      </div>
      <span className="text-xs text-muted-foreground">{value.length}/{maxLength} characters</span>
    </div>
    {pending !== null && <div className="space-y-2 rounded-lg border border-border p-3 text-sm"><p>Replace the current draft text with the imported Markdown?</p><div className="flex flex-wrap gap-2"><Button type="button" size="sm" onClick={() => { onChange(pending); setPending(null); setMessage("Markdown imported into the draft."); }}>Replace text</Button><Button type="button" size="sm" variant="outline" onClick={() => setPending(null)}>Cancel import</Button></div></div>}
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </div>;
}
