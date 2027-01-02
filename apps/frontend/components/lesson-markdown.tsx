"use client";

import { useState } from "react";
import { ArrowDown, ArrowRight, Info, Lightbulb, AlertTriangle, OctagonAlert, Languages, Bookmark } from "lucide-react";
import { parseLessonFlow, parseLessonInline, parseLessonMarkdown, youtubeEmbedUrl, youtubeWatchUrl, type LessonBlock, type LessonYouTube } from "@/lib/lesson-markdown";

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
  const flow = language === "flow" ? parseLessonFlow(text) : null;
  if (flow) return <figure className="min-w-0 rounded-xl border border-sky-200 bg-sky-50 p-3 dark:border-sky-900 dark:bg-sky-950/40">
    <ol aria-label="Process diagram" className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {flow.map((step, index) => <li key={index} className="flex min-w-0 flex-col items-center gap-2 sm:flex-row">
        {index > 0 && <><ArrowDown className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300 sm:hidden" aria-hidden="true"/><ArrowRight className="hidden h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300 sm:block" aria-hidden="true"/></>}
        <span className="w-full rounded-lg border border-sky-300 bg-card px-3 py-2 text-center text-sm font-semibold text-sky-900 dark:border-sky-800 dark:text-sky-200"><Inline text={step}/></span>
      </li>)}
    </ol>
  </figure>;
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

/** Explicit click-to-load prevents any provider request on reading/preview mount. */
function YouTubeBlock({ video }: { video: LessonYouTube }) {
  const [loaded, setLoaded] = useState(false);
  return <figure data-lesson-video className="w-full min-w-0 max-w-full space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
    <figcaption className="font-semibold">{video.title}</figcaption>
    {/* Definite width prevents a minimum height from transferring to the inline size
        via the aspect ratio in narrow mobile Safari cards. The player never sizes its parent. */}
    <div data-lesson-video-frame className="relative aspect-video min-h-[200px] w-full min-w-0 max-w-full overflow-hidden rounded-lg bg-muted">
      {loaded ? <iframe title={video.title} src={youtubeEmbedUrl(video.id)} loading="lazy"
        referrerPolicy="origin" sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen
        className="absolute inset-0 h-full w-full min-w-0 max-w-full rounded-lg border border-border bg-black" />
        : <div className="absolute inset-0 flex min-w-0 max-w-full flex-col items-center justify-center gap-2 p-2 text-center sm:p-4">
          <button type="button" onClick={() => setLoaded(true)} className="min-h-11 max-w-full whitespace-normal break-words rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Load video</button>
          <p className="min-w-0 max-w-full break-words text-xs text-muted-foreground">Loads an external YouTube player. No autoplay.</p>
        </div>}
    </div>
    <a href={youtubeWatchUrl(video.id)} target="_blank" rel="noopener noreferrer" className="break-all text-sm font-medium text-primary underline underline-offset-4">Watch on YouTube (external link)</a>
    <p className="whitespace-pre-wrap text-sm"><strong>After watching:</strong> {video.activity}</p>
  </figure>;
}

export function LessonMarkdown(props: ({ source: string } | { blocks: LessonBlock[] }) & { allowYouTube?: boolean }) {
  const blocks = "source" in props ? parseLessonMarkdown(props.source) : props.blocks;
  return <div className="min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere] text-[15px] leading-[1.75] sm:text-base">
    {blocks.map((block, i) => {
      switch (block.kind) {
        // Page and lesson already have headings; maintain hierarchy while giving
        // Markdown H1/H2/H3 a clear visual distinction.
        case "heading": {
          const H = block.level === 1 ? "h4" : block.level === 2 ? "h5" : "h6";
          return <H key={i} className={block.level === 1 ? "mt-6 border-b border-sky-200 pb-2 text-xl font-bold tracking-tight text-sky-900 dark:border-sky-900 dark:text-sky-200 sm:text-2xl" : block.level === 2 ? "mt-5 text-lg font-semibold text-violet-800 dark:text-violet-300 sm:text-xl" : "mt-3 text-base font-semibold text-sky-800 dark:text-sky-300"}><Inline text={block.text}/></H>;
        }
        case "paragraph": return <p key={i} className="whitespace-pre-wrap"><Inline text={block.text}/></p>;
        case "quote": return <blockquote key={i} className="whitespace-pre-wrap rounded-r-lg border-l-4 border-primary bg-primary/5 px-4 py-3"><Inline text={block.text}/></blockquote>;
        case "callout": {
          const tone = block.tone;
          const tones = {
            note: { icon: Info, label: "Note", style: "border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100" },
            tip: { icon: Lightbulb, label: "Tip", style: "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100" },
            important: { icon: Bookmark, label: "Important", style: "border-violet-500 bg-violet-50 text-violet-900 dark:bg-violet-950/60 dark:text-violet-100" },
            warning: { icon: AlertTriangle, label: "Warning", style: "border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-950/60 dark:text-amber-100" },
            caution: { icon: OctagonAlert, label: "Caution", style: "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-100" },
            khmer: { icon: Languages, label: "ការពន្យល់ជាភាសាខ្មែរ", style: "border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100" },
          } as const;
          const { icon: Icon, label, style } = tones[tone];
          return <aside key={i} aria-label={tone} lang={tone === "khmer" ? "km" : undefined} className={"space-y-2 rounded-xl border-l-4 px-4 py-3 " + style}>
            <p className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 shrink-0" aria-hidden="true"/>{label}</p><p className="whitespace-pre-wrap text-foreground"><Inline text={block.text}/></p>
          </aside>;
        }
        case "rule": return <hr key={i} className="border-border"/>;
        case "youtube": return props.allowYouTube ? <YouTubeBlock key={i + ":" + block.video.id} video={block.video}/> : <CodeBlock key={i} language="youtube" text={block.text}/>;
        case "code": return <CodeBlock key={i} language={block.language} text={block.text}/>;
        case "list": {
          const L = block.ordered ? "ol" : "ul";
          return <L key={i} start={block.ordered ? block.start : undefined} className={(block.ordered ? "list-decimal" : "list-disc") + " space-y-2 pl-6 marker:font-bold marker:text-sky-700 dark:marker:text-sky-300"}>{block.items.map((item,j) => <li key={j} className="rounded-lg border border-border bg-muted/25 px-3 py-2"><Inline text={item}/></li>)}</L>;
        }
        case "table": return <div key={i} className="max-w-full overflow-x-auto rounded-lg border border-border" tabIndex={0} aria-label="Lesson table"><table className="w-full border-collapse text-left text-sm">
          <thead className="bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200"><tr>{block.headers.map((header,j) => <th key={j} scope="col" className="border-b border-border px-3 py-2 font-semibold"><Inline text={header}/></th>)}</tr></thead>
          <tbody>{block.rows.map((row,j) => <tr key={j} className="border-b border-border even:bg-muted/30 last:border-b-0">{row.map((cell,k) => <td key={k} className="px-3 py-2"><Inline text={cell}/></td>)}</tr>)}</tbody>
        </table></div>;
      }
    })}
  </div>;
}
