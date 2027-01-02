/**
 * Bounded lesson Markdown subset. Returns data only: no HTML, DOM or evaluation.
 * Render every text/code token through React escaping. Links are HTTPS only.
 */
export type LessonInline = { kind: "text" | "bold" | "italic" | "highlight" | "code"; text: string } |
  { kind: "link"; text: string; href: string };
export type LessonBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph" | "quote"; text: string }
  | { kind: "callout"; tone: "note" | "tip" | "important" | "warning" | "caution" | "khmer"; text: string }
  | { kind: "code"; language: string; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: string[] }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "youtube"; video: LessonYouTube; text: string }
  | { kind: "rule" };

export type LessonYouTube = { id: string; title: string; activity: string };

const youtubeId = /^[A-Za-z0-9_-]{11}$/;

/** Accept only explicit HTTPS YouTube video URLs. Never use author URLs as iframe sources. */
export function parseYouTubeUrl(value: string): string | null {
  if (!/^https:\/\/[^\s\\\x00-\x1f\x7f]+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname;
    let id: string | null = null;
    if (host === "youtu.be") {
      id = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      if (url.pathname === "/watch") {
        const values = url.searchParams.getAll("v");
        id = values.length === 1 ? values[0]! : null;
      } else {
        id = /^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
      }
    } else if (host === "www.youtube-nocookie.com") {
      id = /^\/embed\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    return id && youtubeId.test(id) ? id : null;
  } catch { return null; }
}

const singleLine = (value: string, max: number) =>
  value.trim().length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);

/** Settings are plain text; unknown or incomplete blocks remain inert code. */
export function parseLessonYouTube(text: string): LessonYouTube | null {
  const lines = text.split("\n");
  if (lines.length !== 3) return null;
  const url = /^url: (.+)$/.exec(lines[0] ?? "")?.[1];
  const title = /^title: (.+)$/.exec(lines[1] ?? "")?.[1];
  const activity = /^activity: (.+)$/.exec(lines[2] ?? "")?.[1];
  const id = url ? parseYouTubeUrl(url) : null;
  if (!id || !title || !activity || !singleLine(title, 160) || !singleLine(activity, 500)) return null;
  return { id, title: title.trim(), activity: activity.trim() };
}

export function youtubeWatchUrl(id: string): string {
  return "https://www.youtube.com/watch?v=" + id;
}

export function youtubeEmbedUrl(id: string): string {
  return "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=0&playsinline=1&cc_load_policy=1";
}

/** Serialize canonical URL only; do not preserve tracking parameters or arbitrary player options. */
export function buildLessonYouTube(url: string, title: string, activity: string): string | null {
  const id = parseYouTubeUrl(url.trim());
  const cleanTitle = title.trim(), cleanActivity = activity.trim();
  if (!id || !singleLine(cleanTitle, 160) || !singleLine(cleanActivity, 500)) return null;
  return ["", "", "\x60\x60\x60youtube", "url: " + youtubeWatchUrl(id), "title: " + cleanTitle, "activity: " + cleanActivity, "\x60\x60\x60", "", ""].join("\n");
}

export function safeLessonLink(value: string): string | null {
  if (!/^https:\/\/[^\s\\]+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.hostname ? url.href : null;
  } catch { return null; }
}

export function parseLessonInline(text: string): LessonInline[] {
  const tokens: LessonInline[] = [];
  const pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|==([^=\n]+)==|\*([^*\n]+)\*|_([^_\n]+)_|(!?)\[([^\]\n]+)\]\(([^)\s]+)\)/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) tokens.push({ kind: "text", text: text.slice(cursor, index) });
    const [raw, code, bold1, bold2, highlight, italic1, italic2, image, label, url] = match;
    if (code !== undefined) tokens.push({ kind: "code", text: code });
    else if (bold1 !== undefined || bold2 !== undefined) tokens.push({ kind: "bold", text: bold1 ?? bold2 ?? "" });
    else if (highlight !== undefined) tokens.push({ kind: "highlight", text: highlight });
    else if (italic1 !== undefined || italic2 !== undefined) tokens.push({ kind: "italic", text: italic1 ?? italic2 ?? "" });
    else if (label !== undefined && url !== undefined) {
      const href = safeLessonLink(url);
      // Images are deliberately links, not automatic third-party requests.
      const title = image === "!" ? "Image: " + label : label;
      tokens.push(href ? { kind: "link", text: title, href } : { kind: "text", text: raw });
    } else tokens.push({ kind: "text", text: raw });
    cursor = index + raw.length;
  }
  if (cursor < text.length) tokens.push({ kind: "text", text: text.slice(cursor) });
  return tokens;
}

const heading = /^(#{1,3})\s+(.+)$/;
const fence = /^```([A-Za-z0-9_+-]{0,20})\s*$/;
const list = /^\s*(?:(\d{1,4})[.)]|([-+*]))\s+(.+)$/;
const quote = /^\s*>\s?(.*)$/;
const rule = /^\s*(?:---+|\*\*\*+)\s*$/;
const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
const tableStart = (line: string, divider: string) => {
  if (!line.includes("|") || !divider.includes("|")) return false;
  const a = cells(line), b = cells(divider);
  return a.length >= 2 && a.length === b.length && b.every(cell => /^:?-{3,}:?$/.test(cell));
};
export function parseLessonMarkdown(source: string): LessonBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: LessonBlock[] = [];
  let i = 0;
  const current = () => lines[i] ?? "";
  const starts = (n: number) => {
    const line = lines[n] ?? "";
    return !line.trim() || heading.test(line) || fence.test(line) || list.test(line) || quote.test(line) || rule.test(line) || tableStart(line, lines[n+1] ?? "");
  };
  while (i < lines.length) {
    const line = current();
    if (!line.trim()) { i++; continue; }
    const code = fence.exec(line);
    if (code) {
      i++;
      const body: string[] = [];
      while (i < lines.length && !/^```\s*$/.test(current())) { body.push(current()); i++; }
      const closed = i < lines.length;
      if (closed) i++;
      const language = (code[1] ?? "").toLowerCase(), text = body.join("\n");
      const video = closed && language === "youtube" ? parseLessonYouTube(text) : null;
      blocks.push(video ? { kind: "youtube", video, text } : { kind: "code", language, text });
      continue;
    }
    const h = heading.exec(line);
    if (h) { blocks.push({ kind: "heading", level: h[1]!.length, text: h[2]! }); i++; continue; }
    if (rule.test(line)) { blocks.push({ kind: "rule" }); i++; continue; }
    if (tableStart(line, lines[i+1] ?? "")) {
      const headers = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && current().includes("|") && cells(current()).length === headers.length && !starts(i)) {
        rows.push(cells(current())); i++;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }
    const q = quote.exec(line);
    if (q) {
      const body: string[] = [];
      while (i < lines.length) { const m = quote.exec(current()); if (!m) break; body.push(m[1] ?? ""); i++; }
      const marker = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|KHMER)\]\s*$/i.exec(body[0] ?? "");
      if (marker) {
        const tone = marker[1]!.toLowerCase() as "note" | "tip" | "important" | "warning" | "caution" | "khmer";
        blocks.push({ kind: "callout", tone, text: body.slice(1).join("\n") });
      } else blocks.push({ kind: "quote", text: body.join("\n") });
      continue;
    }
    const l = list.exec(line);
    if (l) {
      const ordered = l[1] !== undefined;
      const items: string[] = [];
      const start = ordered ? Number(l[1]) : 1;
      while (i < lines.length) {
        const m = list.exec(current());
        if (!m || (m[1] !== undefined) !== ordered) break;
        items.push(m[3]!); i++;
      }
      blocks.push({ kind: "list", ordered, start, items });
      continue;
    }
    const body = [line]; i++;
    while (i < lines.length && !starts(i)) { body.push(current()); i++; }
    blocks.push({ kind: "paragraph", text: body.join("\n") });
  }
  return blocks;
}

/** A small text-only diagram format. Invalid diagrams remain normal code blocks. */
export function parseLessonFlow(text: string): string[] | null {
  const steps = text.trim().split(/\s*->\s*/);
  if (steps.length < 2 || steps.length > 8 || steps.some(step => !step || step.length > 80 || /[\r\n]/.test(step))) return null;
  return steps;
}

/** Paginate only simple legacy concept lists, never split fenced code or tables.
 * Preserve list numbering and all parsed blocks. Rich/explicit reading cards
 * remain authored units. This is presentation only, not a content migration. */
export function lessonConceptPages(source: string): LessonBlock[][] {
  const blocks = parseLessonMarkdown(source);
  const lists = blocks.filter(block => block.kind === "list" && block.ordered && block.items.length > 1);
  if (lists.length !== 1 || blocks.some(block => block.kind !== "paragraph" && block.kind !== "list")) return [blocks];
  const list = lists[0];
  if (!list || list.kind !== "list" || list.items.length > 12) return [blocks];
  const index = blocks.indexOf(list);
  return list.items.map((item, i) => [
    ...(i === 0 ? blocks.slice(0, index) : []),
    { ...list, start: list.start + i, items: [item] },
    ...(i === list.items.length - 1 ? blocks.slice(index + 1) : []),
  ]);
}
