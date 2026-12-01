import { expect, request, test, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { newRoleContext } from "./auth.ts";

// This fixture is deliberately synthetic; never use actual student records,
// exam questions, a live CourseSpec, or a production authentication context.
const API_URL = "http://127.0.0.1:4000";
const ledger = [
  [2,1,1,0,3], [2,1,1,0,3], [2,1,1,0,3], [2,1,1,0,3],
  [2,1,1,0,4], [2,1,1,0,4], [2,1,1,0,4], [2,0,0,1,3],
  [2,1,1,0,4], [2,1,1,0,4], [2,1,1,0,4], [2,1,1,0,4],
  [2,1,1,0,4], [2,1,1,0,5], [0,2,2,0,3], [2,0,0,1,3],
];
const assessments = [
  ["A1.1",2,5,1,3], ["A1.2",4,5,1,3], ["A1.3",5,5,1,4],
  ["A1.4",6,5,1,4], ["A2",8,20,1,4], ["A3.1",10,5,1,3],
  ["A3.2",12,5,1,3], ["A3.3",14,5,1,3], ["A4.1",15,20,2,12],
  ["A4.2",15,10,2,2], ["A5",16,15,1,4],
] as const;
const reviewLines = [
  "SLT review copy", "Declared: 120 h", "all scheduled sessions: 120 h",
  "Recorded assessment allocations: 58 h", "Reconciled candidate: 120 h",
  "not an approved total", "Stored CLO allocations: 120 h",
];

async function checked(response: Awaited<ReturnType<APIRequestContext["get"]>>) {
  expect(response.ok(), `HTTP ${response.status()}: ${await response.text()}`).toBeTruthy();
  return response;
}

// Read the named ZIP entry using the central directory, not local sizes
// (which may be absent when a streaming ZIP uses data descriptors).
function wordXml(zip: Buffer): string {
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  let end = zip.length - 22;
  while (end >= Math.max(0, zip.length - 65557) && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < Math.max(0, zip.length - 65557)) throw new Error("DOCX ZIP directory missing");
  const entries = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  for (let i = 0; i < entries; i++) {
    expect(zip.readUInt32LE(offset)).toBe(0x02014b50);
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (name === "word/document.xml") {
      expect(zip.readUInt32LE(local)).toBe(0x04034b50);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      expect([0, 8]).toContain(method);
      return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("word/document.xml missing");
}

test("#1280 TSA301-shaped synthetic review PDF and Word downloads", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const db = new URL(process.env.DATABASE_URL ?? "postgresql://ci:ci@127.0.0.1:5432/dse_browser");
  if (!["localhost", "127.0.0.1"].includes(db.hostname) || db.pathname !== "/dse_browser") {
    throw new Error("Export regression requires disposable local dse_browser");
  }
  const token = process.env.BROWSER_SMOKE_ADMIN_TOKEN?.trim();
  if (!token) throw new Error("Isolated browser admin token required");
  const api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
  const context = await newRoleContext(browser, "admin");
  try {
    // Unique per retry; no deletion, approved record rewrite, or offering binding.
    const code = `TSA-UAT-${Date.now()}`;
    const created = await checked(await api.post("/api/courses", { data: {
      code, title: "Synthetic forecasting export fixture", credits: 3, totalSltHours: 120,
    } }));
    const course = await created.json() as { id: string };
    const root = `/api/courses/${course.id}/spec`;
    await checked(await api.put(`${root}/courseInfo`, { data: { description: "Synthetic review fixture only; no academic approval." } }));
    const methods = await (await checked(await api.get("/api/methods"))).json() as { teaching: { id: string }[] };
    const method = methods.teaching[0];
    if (!method) throw new Error("Seeded teaching method missing");
    const clos = [34,40,32,14].map((hours, i) => ({
      id: crypto.randomUUID(), code: `CLO${i+1}`, description: `Synthetic outcome ${i+1}`,
      mappedPlos: [`PLO${[10,3,2,5][i]}`], sltHours: hours, teachingMethodIds: [method.id],
      status: "active",
    }));
    await checked(await api.put(`${root}/clos`, { data: { items: clos } }));
    await checked(await api.put(`/api/teaching-learning/${course.id}`, { data: {
      philosophyTags: ["Student-centred"], philosophyStatement: "Synthetic guided notebook learning.",
      teachingMethodIds: [method.id], activeLearningStrategyIds: ["data-investigation"],
    } }));
    const weeks = ledger.map(([lectureHours,tutorialHours,practiceHours,otherHours,selfStudyHours], i) => {
      const week = i+1;
      const due = assessments.filter(item => item[1] === week);
      const lloItems = Array.from({length: [10,15].includes(week) ? 4 : 3}, (_, n) => `UAT-LLO-${week}-${n+1}`);
      return {
        id: crypto.randomUUID(), week, topic: `UAT-TOPIC-${week}-END`, cloCodes: clos.map(c => c.code),
        lloItems, lessonLearningOutcomes: lloItems.map(description => ({ id: crypto.randomUUID(), description })),
        activities: ["Synthetic practice"], lectureHours,tutorialHours,practiceHours,otherHours,selfStudyHours,
        teachingMethodIds: [method.id], sessionType: due.length ? "teaching_and_assessment" : "teaching",
        assessment: due.map(item => item[0]).join(", "),
      };
    });
    expect(weeks.flatMap(w => w.lloItems)).toHaveLength(50);
    await checked(await api.put(`${root}/slt`, { data: { weeks } }));
    const items = assessments.map(([name,dueWeek,weight]) => ({
      id: crypto.randomUUID(), name: `UAT-${name}-END`, type: ["A2","A5"].includes(name) ? "Exam" : "Assignment",
      mode: name.startsWith("A3") || name === "A4.1" ? "group" : "individual",
      weight, dueWeek, cloCodes: clos.map(c => c.code), status: "active",
      description: "Synthetic assessment placeholder, no questions or keys.",
    }));
    await checked(await api.put(`${root}/assessmentPlan`, { data: { items } }));
    await checked(await api.put(`/api/assessment-template/${course.id}`, { data: { items: assessments.map(([name,dueWeek,,supervised,independent], i) => ({
      assessmentId: items[i]!.id, assessmentCategory: name === "A5" ? "final" : "continuous",
      topicNumbers: [Math.min(dueWeek, 15)], physicalSltHours: supervised, onlineSltHours: 0, independentSltHours: independent,
    })) } }));
    const bindingUrl = `/api/programme/grading-scales/course-specs/${course.id}`;
    const binding = await (await checked(await api.get(bindingUrl))).json() as { gradingScaleVersion: { id: string } | null };
    if (!binding.gradingScaleVersion) throw new Error("Seeded effective grading scale missing");
    await checked(await api.put(bindingUrl, { data: { gradingScaleVersionId: binding.gradingScaleVersion.id } }));

    const page = await context.newPage();
    await page.goto(`/courses/${course.id}/spec?tab=documentPreview`);
    await expect(page.getByRole("heading", { name: "AUN Course Specification Preview" })).toBeVisible();
    const download = page.getByRole("button", { name: "Download", exact: true });
    await expect(download).toBeEnabled();
    const pages = page.locator("[data-doc-page]");
    await expect(pages.first()).toBeVisible();
    const expectedMarkers = [...weeks.map(w => w.topic), ...weeks.flatMap(w => w.lloItems), ...items.map(a => a.name)];
    const preview = (await pages.allTextContents()).join(" ");
    for (const marker of [...expectedMarkers, ...reviewLines]) expect(preview).toContain(marker);
    const pageCount = await pages.count();
    expect(pageCount).toBeGreaterThan(1);

    // The DOM can contain all rows while the raster PDF clips them. Verify the
    // actual assessment table geometry against the footer and page bounds.
    const assessmentPages = page.locator("[data-assessment-plan-page]");
    await expect(assessmentPages).toHaveCount(3);
    const assessmentRows = assessmentPages.locator(".section17-assessment-table > tbody > tr");
    await expect(assessmentRows).toHaveCount(items.length);
    for (const item of items) {
      await expect(assessmentRows.filter({ hasText: item.name })).toHaveCount(1);
    }
    await expect(assessmentPages.locator(".section17-assessment-table tfoot")).toHaveCount(1);
    for (const assessmentPage of await assessmentPages.all()) {
      const table = await assessmentPage.locator(".section17-assessment-table").boundingBox();
      const footer = await assessmentPage.locator(":scope > div.absolute").boundingBox();
      expect(table).not.toBeNull();
      expect(footer).not.toBeNull();
      expect(table!.y + table!.height).toBeLessThanOrEqual(footer!.y);
    }

    await download.click();
    const pdfPromise = page.waitForEvent("download", { timeout: 100_000 });
    await page.getByRole("menuitem", { name: "Download PDF" }).click();
    const pdf = await pdfPromise;
    expect(pdf.suggestedFilename()).toBe(`${code}-course-specification-review.pdf`);
    const pdfPath = testInfo.outputPath("tsa301-review.pdf");
    await pdf.saveAs(pdfPath);
    const pdfBytes = await readFile(pdfPath);
    const pdfSource = pdfBytes.toString("latin1");
    expect(pdfSource.startsWith("%PDF-")).toBeTruthy();
    expect(pdfSource.match(/\/Type\s*\/Page\b/g)?.length).toBe(pageCount);
    expect(pdfSource).toContain("/Subtype /Image");
    expect(pdfBytes.length).toBeGreaterThan(10_000);

    await expect(download).toBeEnabled();
    await download.click();
    const wordPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download Word" }).click();
    const word = await wordPromise;
    expect(word.suggestedFilename()).toBe(`${code}-course-specification-review.docx`);
    const wordPath = testInfo.outputPath("tsa301-review.docx");
    await word.saveAs(wordPath);
    const xml = wordXml(await readFile(wordPath));
    const wordText = xml.replace(/<[^>]*>/g, "");
    for (const marker of [...expectedMarkers, ...reviewLines]) expect(wordText).toContain(marker);

    // #1392: reuse the disposable fixture to exercise rendered Review & Submit
    // colors in both themes. Capture evidence without submitting or editing it.
    await page.goto(`/courses/${course.id}/spec?tab=reviewSubmit`);
    await expect(page.getByText("Course Specification Readiness", { exact: true })).toBeVisible();
    const validation = page.getByText("Validation check", { exact: true }).locator("..").getByRole("button");
    await expect(validation).toBeVisible();
    await expect(validation).not.toContainText("Checking…");
    const backgrounds: string[] = [];
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark");
      const colors = await validation.evaluate((element) => {
        const color = getComputedStyle(element).backgroundColor;
        const label = element.querySelector("span.text-foreground");
        return { color, foreground: label ? getComputedStyle(label).color : null };
      });
      expect(colors.foreground).not.toBeNull();
      backgrounds.push(colors.color);
      await page.screenshot({ path: testInfo.outputPath(`review-submit-${theme}-desktop.png`), fullPage: true, animations: "disabled" });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(validation).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`review-submit-${theme}-mobile.png`), fullPage: true, animations: "disabled" });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    expect(backgrounds[0]).not.toBe(backgrounds[1]);

    const after = await (await checked(await api.get(root))).json() as { review: { status: string; submissionVersion: number } };
    expect(after.review.status).toBe("draft");
    expect(after.review.submissionVersion).toBe(0);
  } finally {
    await context.close();
    await api.dispose();
  }
});
