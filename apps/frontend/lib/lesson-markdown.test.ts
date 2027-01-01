import { describe, expect, test } from "bun:test";
import { parseLessonInline, parseLessonMarkdown, safeLessonLink, parseLessonFlow, lessonConceptPages } from "./lesson-markdown";

describe("Safe lesson Markdown", () => {
  test("headings, formatted text, list, quote, table and fenced code preserve data", () => {
    const source = "# Topic\n\n## Example\n\n**Bold** ==Key== `code`\n\n- One\n- Two\n\n> Tip\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```html\n<script>alert(1)</script>\n```";
    expect(parseLessonMarkdown(source).map(b => b.kind)).toEqual(["heading","heading","paragraph","list","quote","table","code"]);
    expect(parseLessonMarkdown(source).at(-1)).toEqual({kind:"code",language:"html",text:"<script>alert(1)</script>"});
    expect(parseLessonInline("**Bold** ==Key== `code`").filter(t => t.kind !== "text")).toEqual([{kind:"bold",text:"Bold"},{kind:"highlight",text:"Key"},{kind:"code",text:"code"}]);
    expect(parseLessonMarkdown("| A | B |\n| --- | --- |\n| 1 | 2 |")[0]).toEqual({kind:"table",headers:["A","B"],rows:[["1","2"]]});
  });
  test("legacy plain text and incomplete markup are retained", () => {
    expect(parseLessonMarkdown("Plain text\nnext line")).toEqual([{kind:"paragraph",text:"Plain text\nnext line"}]);
    expect(parseLessonMarkdown("```js\nconst x = 1;")).toEqual([{kind:"code",language:"js",text:"const x = 1;"}]);
    expect(parseLessonInline("Unclosed **bold")).toEqual([{kind:"text",text:"Unclosed **bold"}]);
    expect(parseLessonMarkdown("3. Three\n4. Four")).toEqual([{kind:"list",ordered:true,start:3,items:["Three","Four"]}]);
  });
  test("typed callouts preserve Khmer and leave ordinary quotes unchanged", () => {
    expect(parseLessonMarkdown("> [!TIP]\n> **សូមចងចាំ**\n> Example")).toEqual([{kind:"callout",tone:"tip",text:"**សូមចងចាំ**\nExample"}]);
    expect(parseLessonMarkdown("> [!WARNING]\n> Avoid unsafe links")).toEqual([{kind:"callout",tone:"warning",text:"Avoid unsafe links"}]);
    expect(parseLessonMarkdown("> Normal quote")).toEqual([{kind:"quote",text:"Normal quote"}]);
    expect(parseLessonMarkdown("> [!UNKNOWN]\n> Text")).toEqual([{kind:"quote",text:"[!UNKNOWN]\nText"}]);
  });
  test("raw HTML is literal, unsafe destinations never create links", () => {
    const raw = '<img src=x onerror="alert(1)">';
    expect(parseLessonInline(raw)).toEqual([{kind:"text",text:raw}]);
    for (const url of ["javascript:alert(1)","data:text/html,foo","//example.com","http://example.com","https://user:pass@example.com","https://example.com\\evil"]) expect(safeLessonLink(url)).toBeNull();
    expect(parseLessonInline("[bad](javascript:alert)")).toEqual([{kind:"text",text:"[bad](javascript:alert)"}]);
    expect(parseLessonInline("[Guide](https://example.com/guide)")).toEqual([{kind:"link",text:"Guide",href:"https://example.com/guide"}]);
    expect(parseLessonInline("![Diagram](https://example.com/diagram.png)")).toEqual([{kind:"link",text:"Image: Diagram",href:"https://example.com/diagram.png"}]);
  });
});

describe("Learning layout adapters", () => {
  test("supports explicit Khmer without changing ordinary callouts", () => {
    expect(parseLessonMarkdown("> [!KHMER]\n> សូមចងចាំ JavaScript")).toEqual([{kind:"callout",tone:"khmer",text:"សូមចងចាំ JavaScript"}]);
  });
  test("text-only flow is bounded and remains literal", () => {
    expect(parseLessonFlow("Input -> Process -> Output")).toEqual(["Input","Process","Output"]);
    expect(parseLessonFlow("<script> -> Output")).toEqual(["<script>","Output"]);
    for (const bad of ["One", "One -> ", "A\nB -> C", "A".repeat(81) + " -> B", Array(9).fill("A").join(" -> ")]) expect(parseLessonFlow(bad)).toBeNull();
  });
  test("legacy list becomes readable pages without losing text or numbering", () => {
    expect(lessonConceptPages("Target\n\n3. Third\n4. Fourth\n\nSummary")).toEqual([
      [{kind:"paragraph",text:"Target"},{kind:"list",ordered:true,start:3,items:["Third"]}],
      [{kind:"list",ordered:true,start:4,items:["Fourth"]},{kind:"paragraph",text:"Summary"}],
    ]);
    const rich = "Intro\n\n1. One\n2. Two\n\n```js\n1. Not a concept\n```";
    expect(lessonConceptPages(rich)).toEqual([parseLessonMarkdown(rich)]);
  });
});


// Textbook reading bounds and citations: legacy content remains valid.
import { LEARNING_HUB_READING_MAX, LearningHubReadingBlockSchema } from "@dse-pms/shared-types";
describe("ILH textbook reading", () => {
  test("accepts legacy and longer chapters, rejects oversized content", () => {
    expect(LearningHubReadingBlockSchema.safeParse({ title: "Week 1", text: "x".repeat(3000) }).success).toBe(true);
    expect(LearningHubReadingBlockSchema.safeParse({ title: "Week 1", text: "x".repeat(LEARNING_HUB_READING_MAX) }).success).toBe(true);
    expect(LearningHubReadingBlockSchema.safeParse({ title: "Week 1", text: "x".repeat(LEARNING_HUB_READING_MAX + 1) }).success).toBe(false);
  });
  test("references remain safe links; images never auto-load", () => {
    expect(parseLessonInline("[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html)")).toEqual([{kind:"link",text:"RFC 9110",href:"https://www.rfc-editor.org/rfc/rfc9110.html"}]);
    expect(parseLessonInline("![Figure](https://example.com/figure.png)")).toEqual([{kind:"link",text:"Image: Figure",href:"https://example.com/figure.png"}]);
    expect(safeLessonLink("javascript:alert(1)")).toBeNull();
  });
});
