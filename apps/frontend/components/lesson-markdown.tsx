"use client";

import { useState } from "react";
import { parseLessonInline, parseLessonMarkdown } from "@/lib/lesson-markdown";

function Inline({ text }: { text: string }) {
  return <span lang={/[\u1780-\u17ff]/.test(text) ? "km" : undefined}>{parseLessonInline(text).map((token, i) => {
    switch (token.kind) {
      case "bold": return <strong key={i} className="font-semibold">{token.text}</strong>;
      case "italic": return <em key={i}>{token.text}</em>;
      case "highlight": return <mark key={i} className="rounded-sm bg-amber-200 px-0.5 text-amber-950 dark:bg-amber-300/25 dark:text-amber-100">{token.text}</mark>;
      case "code": return <code key={i} className="break-words rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] text-primary">{token.text}</code>;
      case "link": return <a key={i} href={token.href} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-primary underline underline-offset-4">{token.text}</a>;
      default: return <span key={i}>{token.text}</span>;
    }
  })}</span>;
}

/** Lightweight lexical coloring, not execution or HTML injection. */
function CodeBlock({ language, text }: { language: string; text: string }) {
  const [copyStatus, setCopyStatus] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("Copied");
    } catch { setCopyStatus("Copy unavailable — select the code manually"); }
  };
  const supported = /^(js|javascript|ts|typescript|html|css|json|python|py|sql|bash|sh)$/.test(language);
  const lex = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|<\/?[\w-]+[^>]*>|\b(?:const|let|var|function|return|if|else|for|while|class|new|import|export|async|await|true|false|null|undefined|def|print|SELECT|FROM|WHERE|JOIN|INSERT|UPDATE)\b|\b\d+(?:\.\d+)?\b)/g;
  const parts = supported ? text.split(lex) : [text];
  return <div className="min-w-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 text-slate-100">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 px-4 py-2 text-xs font-medium text-slate-300">
      <span className="uppercase tracking-wide">{language || "Code"}</span>
      <button type="button" onClick={() => void copy()} className="min-h-9 rounded-md border border-slate-600 px-3 text-slate-100 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" aria-label={"Copy " + (language || "plain") + " code"}>Copy code</button>
      <span role="status" className="w-full empty:hidden">{copyStatus}</span>
    </div>
    <pre className="max-w-full overflow-x-auto p-4 font-mono text-sm leading-6" tabIndex={0} aria-label={(language || "Plain") + " code"}><code>{parts.map((part,i) => {
      if (i % 2 === 0) return part;
      const tone = /^(\/\/|\/\*|<!--|#)/.test(part) ? "text-slate-400" : /^['"`]/.test(part) ? "text-emerald-300" : /^</.test(part) ? "text-sky-300" : /^\d/.test(part) ? "text-amber-300" : "text-violet-300";
      return <span key={i} className={tone}>{part}</span>;
    })}</code></pre>
  </div>;
}

export function LessonMarkdown({ source }: { source: string }) {
  const blocks = parseLessonMarkdown(source);
  return <div className="min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere] text-base leading-7">
    {blocks.map((block, i) => {
      switch (block.kind) {
        // Page and lesson already have headings; maintain hierarchy while giving
        // Markdown H1/H2/H3 a clear visual distinction.
        case "heading": {
          const H = block.level === 1 ? "h4" : block.level === 2 ? "h5" : "h6";
          return <H key={i} className={block.level === 1 ? "mt-6 text-2xl font-bold tracking-tight" : block.level === 2 ? "mt-4 text-xl font-semibold" : "mt-3 text-lg font-semibold"}><Inline text={block.text}/></H>;
        }
        case "paragraph": return <p key={i} className="whitespace-pre-wrap"><Inline text={block.text}/></p>;
        case "quote": return <blockquote key={i} className="whitespace-pre-wrap rounded-r-lg border-l-4 border-primary bg-primary/5 px-4 py-3"><Inline text={block.text}/></blockquote>;
        case "callout": {
          const tone = block.tone;
          const style = tone === "warning" || tone === "caution" ? "border-amber-600 bg-amber-500/10" : tone === "tip" ? "border-emerald-600 bg-emerald-500/10" : "border-primary bg-primary/5";
          return <aside key={i} aria-label={tone} className={"space-y-1 rounded-r-lg border-l-4 px-4 py-3 " + style}>
            <p className="font-semibold capitalize">{tone}</p><p className="whitespace-pre-wrap"><Inline text={block.text}/></p>
          </aside>;
        }
        case "rule": return <hr key={i} className="border-border"/>;
        case "code": return <CodeBlock key={i} language={block.language} text={block.text}/>;
        case "list": {
          const L = block.ordered ? "ol" : "ul";
          return <L key={i} start={block.ordered ? block.start : undefined} className={(block.ordered ? "list-decimal" : "list-disc") + " space-y-1 pl-6"}>{block.items.map((item,j) => <li key={j}><Inline text={item}/></li>)}</L>;
        }
        case "table": return <div key={i} className="max-w-full overflow-x-auto rounded-lg border border-border" tabIndex={0} aria-label="Lesson table"><table className="w-full border-collapse text-left text-sm">
          <thead className="bg-muted"><tr>{block.headers.map((header,j) => <th key={j} scope="col" className="border-b border-border px-3 py-2 font-semibold"><Inline text={header}/></th>)}</tr></thead>
          <tbody>{block.rows.map((row,j) => <tr key={j} className="border-b border-border last:border-b-0">{row.map((cell,k) => <td key={k} className="px-3 py-2"><Inline text={cell}/></td>)}</tr>)}</tbody>
        </table></div>;
      }
    })}
  </div>;
}
