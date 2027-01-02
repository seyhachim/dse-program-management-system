import { devices, expect, test, webkit, type Locator, type Page } from "@playwright/test";
import { DEV_TOKEN_STORAGE_KEY, newRoleContext } from "./auth.ts";

const A = "ilh-ci-class-a", B = "ilh-ci-class-b", WEEK = "ilh-ci-week";
const API = "http://127.0.0.1:4000/api/student-portal";
const path = (offering: string) => API + "/courses/" + offering + "/learning-hub/weeks/" + WEEK;
const localTime = (ms: number) => {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const tokenHeader = (token: string) => ({ Authorization: "Bearer " + token });
async function noHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
// A viewport-only check can miss overflow inside a clipped/scrollable card.
async function videoFitsReading(reading: Locator) {
  const figure = reading.locator("[data-lesson-video]");
  const frame = figure.locator("[data-lesson-video-frame]");
  await expect(figure).toBeVisible();
  await expect(frame).toBeVisible();
  await expect.poll(() => reading.evaluate(element => {
    const figure = element.querySelector<HTMLElement>("[data-lesson-video]")!;
    const frame = figure.querySelector<HTMLElement>("[data-lesson-video-frame]")!;
    const child = frame.firstElementChild as HTMLElement;
    const bounds = [element, figure, frame, child].map(node => node.getBoundingClientRect());
    return Math.max(
      ...bounds.slice(1).map((rect, i) => Math.max(bounds[i]!.left - rect.left, rect.right - bounds[i]!.right)),
      figure.scrollWidth - figure.clientWidth,
      frame.scrollWidth - frame.clientWidth,
      child.scrollWidth - child.clientWidth,
    );
  })).toBeLessThanOrEqual(1);
  await expect.poll(() => frame.evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThan(100);
}
async function openLearning(page: Page, offering: string) {
  await page.goto("/portal/courses/" + offering);
  await page.getByRole("tab", { name: "Learning", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Interactive Learning Hub" })).toBeVisible();
  await page.getByRole("link", { name: /Week 1.*Synthetic HTML foundations/ }).click();
  await expect(page).toHaveURL(new RegExp("/portal/courses/" + offering + "/learning/" + WEEK + "$"));
}

test.describe("Learning Hub isolated end-to-end mobile acceptance", () => {
  test.skip(process.env.LEARNING_HUB_BROWSER_TESTS !== "1", "Dedicated synthetic browser database required");
  test.describe.configure({ retries: 0 });
  test("resources: exact approved rows, keyboard disclosure, safe links, and responsive themes", async ({ browser, request }) => {
    const student = await newRoleContext(browser, "student");
    const token = process.env.BROWSER_SMOKE_STUDENT_TOKEN!;
    const coursePath = API + "/courses/" + A;
    try {
      const response = await request.get(coursePath, { headers: tokenHeader(token) });
      expect(response.ok()).toBeTruthy();
      const detail = await response.json();
      expect(detail.specAvailable).toBe(true);
      expect(detail.resources).toHaveLength(7);
      expect(detail.resources.find((item: { title: string }) => item.title === "Synthetic reference book"))
        .toMatchObject({ section: "Reference", kind: "RECOMMENDED", authors: "Example Author", isbn: "9781234567897" });
      expect((await request.get(coursePath, { headers: tokenHeader(process.env.LEARNING_HUB_STUDENT_B_TOKEN!) })).status()).toBe(404);

      const page = await student.newPage();
      await page.setViewportSize({ width: 375, height: 850 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/portal/courses/" + A);
      await page.getByRole("tab", { name: "Resources", exact: true }).click();
      const resources = page.getByRole("region", { name: "Learning resources", exact: true });
      await expect(resources.getByRole("heading", { name: "Learning resources" })).toBeVisible();
      await expect(resources.locator("details")).toHaveCount(6);
      const first = resources.locator("details").first();
      await expect(first.locator("summary")).toContainText("Textbooks & books");
      await expect(first.locator("summary")).toContainText("2 entries");
      await expect(first).toHaveJSProperty("open", true);
      await expect(resources.locator("details[open]")).toHaveCount(1);
      await expect(resources.getByText("Synthetic textbook", { exact: true })).toBeVisible();
      await expect(resources.getByText("Required", { exact: true })).toBeVisible();
      await expect(resources.getByText("Recommended", { exact: true })).toBeVisible();
      await expect(resources.getByText("Example Author · Example Press · 2025 · ISBN 9781234567897")).toBeVisible();
      await expect(first.getByRole("link")).toHaveCount(0);

      const reference = resources.locator("details").nth(1);
      const summary = reference.locator("summary");
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(reference).toHaveJSProperty("open", true);
      const external = reference.getByRole("link", { name: /Open Synthetic web reference/ });
      await expect(external).toHaveAttribute("href", "https://example.org/reference");
      await expect(external).toHaveAttribute("rel", "noopener noreferrer");
      await expect(external).toHaveAttribute("target", "_blank");
      await summary.focus();
      await page.keyboard.press("Space");
      await expect(reference).toHaveJSProperty("open", false);
      await summary.click();
      for (let i = 2; i < 6; i++) await resources.locator("summary").nth(i).click();
      await expect(resources.locator("details[open]")).toHaveCount(6);
      await expect(resources.locator("li")).toHaveCount(7);
      await expect(resources.getByText("Software / tool", { exact: true })).toBeVisible();
      await expect(resources.getByText("Lecture slides", { exact: true })).toBeVisible();
      await expect(resources.getByText("Synthetic AI practice", { exact: true })).toBeVisible();
      const legacy = resources.locator("li").filter({ hasText: "Synthetic legacy resource" });
      await expect(legacy.getByText("Legacy type", { exact: true })).toBeVisible();
      await expect(legacy.getByText("Link unavailable")).toBeVisible();
      await expect(legacy.getByRole("link")).toHaveCount(0);
      await expect(resources.locator('a[href^="javascript:"]')).toHaveCount(0);
      for (const mode of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: mode });
        await expect(page.locator("html")).toHaveClass(new RegExp("\\b" + mode + "\\b"));
        for (const width of [320, 375, 768, 1024]) {
          await page.setViewportSize({ width, height: 850 });
          await noHorizontalOverflow(page);
          await expect.poll(() => resources.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
        }
      }
      await page.getByRole("tab", { name: "Learning", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Interactive Learning Hub" })).toBeVisible();
    } finally {
      await student.close();
    }
  });

  test("iPhone WebKit: unsaved lecturer video is contained in the narrow reading card", async () => {
    test.setTimeout(90_000);
    const browser = await webkit.launch();
    try {
      const context = await browser.newContext({ ...devices["iPhone 13"], baseURL: "http://127.0.0.1:3000" });
      await context.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: DEV_TOKEN_STORAGE_KEY, value: process.env.BROWSER_SMOKE_LECTURER_TOKEN! });
      const staff = await context.newPage();
      await staff.goto("/course-delivery");
      await staff.getByLabel("Course section").selectOption(A);
      await staff.getByRole("link", { name: "Open Learning Hub", exact: true }).click();
      const panel = staff.locator("section").filter({ has: staff.getByRole("heading", { name: "Interactive Learning Hub", exact: true }) }).last();
      await panel.getByRole("button", { name: "Create library version" }).click();
      await panel.getByRole("button", { name: "Add reading section", exact: true }).click();
      await panel.getByLabel("Reading title 1").fill("Mobile reading");
      const editor = panel.getByRole("group", { name: "Reading text 1 editor", exact: true });
      await editor.getByLabel("Reading text 1", { exact: true }).fill("## Learning objectives\n\n" + "```youtube\nurl: https://www.youtube.com/watch?v=AbCdEF_123-\ntitle: Synthetic WebKit lesson\nactivity: Explain the example.\n```");
      await editor.getByRole("button", { name: "Split", exact: true }).click();
      const preview = editor.getByRole("region", { name: "Reading text 1 preview", exact: true });
      let providerLoads = 0;
      await staff.route("https://www.youtube-nocookie.com/**", async route => {
        providerLoads++;
        await route.fulfill({ contentType: "text/html", body: "<p>Mock WebKit video player</p>" });
      });
      for (const width of [320, 375, 390, 430, 768, 1280]) {
        await staff.setViewportSize({ width, height: 850 });
        await videoFitsReading(preview);
        await noHorizontalOverflow(staff);
        await expect(preview.locator("iframe")).toHaveCount(0);
      }
      expect(providerLoads).toBe(0);
      await staff.setViewportSize({ width: 390, height: 850 });
      await preview.getByRole("button", { name: "Load video" }).click();
      await expect(preview.frameLocator("iframe").getByText("Mock WebKit video player")).toBeVisible();
      for (const width of [320, 375, 390, 430, 768, 1280]) {
        await staff.setViewportSize({ width, height: 850 });
        await videoFitsReading(preview);
        await noHorizontalOverflow(staff);
      }
      expect(providerLoads).toBe(1);
      // Never save the lecturer draft; synthetic data and existing publication untouched.
      await context.close();
    } finally { await browser.close(); }
  });

  test("lecturer authors once, publishes two schedules; student submits, lecturer reviews", async ({ browser, request }) => {
    test.setTimeout(150_000);
    const lecturer = await newRoleContext(browser, "lecturer");
    const studentA = await newRoleContext(browser, "student");
    const tokenA = process.env.BROWSER_SMOKE_STUDENT_TOKEN!;
    const tokenB = process.env.LEARNING_HUB_STUDENT_B_TOKEN!;
    const studentB = await browser.newContext();
    await studentB.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: DEV_TOKEN_STORAGE_KEY, value: tokenB });
    try {
      const staff = await lecturer.newPage();
      await staff.setViewportSize({ width: 375, height: 650 });
      await staff.goto("/course-delivery");
      await staff.getByLabel("Course section").selectOption(A);
      const panel = staff.locator("section").filter({ has: staff.getByRole("heading", { name: "Interactive Learning Hub", exact: true }) }).last();
      const workspace = staff.locator('main[aria-label="Course delivery workspace"]');
      await expect(workspace).toBeVisible();
      await expect.poll(() => workspace.evaluate(e => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
      await workspace.hover();
      await staff.mouse.wheel(0, 380);
      await expect.poll(() => workspace.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
      await workspace.evaluate(e => { e.scrollTop = 0; });
      await staff.getByRole("link", { name: "Open Learning Hub", exact: true }).click();
      await expect(panel.getByRole("heading", { name: "Interactive Learning Hub", exact: true })).toBeInViewport();
      await noHorizontalOverflow(staff);
      await staff.setViewportSize({ width: 768, height: 800 });
      await noHorizontalOverflow(staff);
      await staff.setViewportSize({ width: 375, height: 850 });
      await panel.getByRole("button", { name: "Create library version" }).click();
      await panel.getByLabel("Lesson title").fill("Synthetic mobile HTML lesson");
      await panel.getByLabel("Read — core explanation", { exact: true }).fill("Recognize HTML headings and structure.");
      await panel.getByLabel("Try — guided activities", { exact: true }).fill("Implement the starter markup.");
      await panel.getByLabel("Test — practical challenge", { exact: true }).fill("Write a heading and explain it.");
      await panel.getByRole("button", { name: "Add reading section", exact: true }).click();
      await panel.getByLabel("Reading title 1").fill("Understand headings");
      let richText = "# Semantic headings\n\nA **semantic heading** describes the ==structure==.\n\n## Example\n\n```html\n<h1>My title</h1>\n```\n\n| Element | Meaning |\n| --- | --- |\n| h1 | Heading |\n\n> [!TIP]\n> សូមចងចាំ HTML\n\n[Guide](https://example.com/guide)\n\n<img src=x onerror=alert(1)>\n\n[Unsafe](javascript:alert)\n\n> [!KHMER]\n> សូមអាន HTML\n\n```flow\nHTML -> Browser -> Page\n```" + "\n\n" + "Inspect the heading, check its structure, and explain the browser result.\n\n".repeat(48) + "## Chapter end\n\nThe complete chapter is preserved.";
      expect(richText.length).toBeGreaterThan(3000);
      expect(richText.length).toBeLessThan(12000);
      await expect(panel.getByLabel("Reading text 1", { exact: true })).toHaveAttribute("maxlength", "12000");
      await panel.getByLabel("Reading text 1 Markdown file", { exact: true }).setInputFiles({ name: "synthetic.md", mimeType: "text/markdown", buffer: Buffer.from(richText) });
      await expect(panel.getByLabel("Reading text 1", { exact: true })).toHaveValue(richText);
      const readingEditor = panel.getByRole("group", { name: "Reading text 1 editor", exact: true });
      await readingEditor.getByRole("button", { name: "Split", exact: true }).click();
      await expect(readingEditor.getByLabel("Reading text 1", { exact: true })).toHaveValue(richText);
      await expect(readingEditor.getByRole("region", { name: "Reading text 1 preview" }).getByRole("heading", { name: "Semantic headings" })).toBeVisible();
      await readingEditor.getByRole("button", { name: "Preview", exact: true }).click();
      const preview = panel.getByRole("region", { name: "Reading text 1 preview" });
      await expect(preview.getByRole("heading", { name: "Semantic headings" })).toBeVisible();
      await expect(preview.getByRole("table")).toBeVisible();
      await expect(preview.getByRole("complementary", { name: "tip" }).locator("[lang=km]")).toHaveText("សូមចងចាំ HTML");
      await expect(preview.getByRole("button", { name: "Copy html code" })).toBeVisible();
      await expect(preview.locator("img")).toHaveCount(0);
      await expect(preview.getByRole("link", { name: "Unsafe" })).toHaveCount(0);
      await readingEditor.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(panel.getByLabel("Reading text 1", { exact: true })).toHaveValue(richText);
      await readingEditor.getByRole("button", { name: "Reading text 1: H2", exact: true }).click();
      await expect(panel.getByLabel("Reading text 1", { exact: true })).toHaveValue(/## Subheading/);
      await panel.getByLabel("Reading text 1", { exact: true }).fill(richText);
      await panel.getByLabel("Reading text 1 Markdown file", { exact: true }).setInputFiles({ name: "replace.md", mimeType: "text/markdown", buffer: Buffer.from("# Replacement") });
      await readingEditor.getByRole("button", { name: "Cancel import" }).click();
      await expect(panel.getByLabel("Reading text 1", { exact: true })).toHaveValue(richText);
      const videoId = "AbCdEF_123-";
      const videoTitle = "Synthetic YouTube lesson";
      const videoPrompt = "Explain the observed heading.";
      const videoUrl = "https://www.youtube-nocookie.com/embed/" + videoId + "?autoplay=0&playsinline=1&cc_load_policy=1";
      const readingInput = readingEditor.getByLabel("Reading text 1", { exact: true });
      await readingInput.press("Control+End");
      await readingEditor.getByRole("button", { name: "Insert YouTube video" }).click();
      await readingEditor.getByLabel("YouTube video URL").fill("https://evil.test/watch?v=" + videoId);
      await readingEditor.getByLabel("Video title").fill(videoTitle);
      await readingEditor.getByLabel("After-watching activity").fill(videoPrompt);
      await readingEditor.getByRole("button", { name: "Insert video", exact: true }).click();
      await expect(readingEditor.getByRole("status")).toContainText("valid HTTPS YouTube");
      await expect(readingInput).toHaveValue(richText);
      await readingEditor.getByLabel("YouTube video URL").fill("https://youtu.be/" + videoId + "?si=tracking");
      await readingEditor.getByRole("button", { name: "Insert video", exact: true }).click();
      const addition = "\n\n```youtube\nurl: https://www.youtube.com/watch?v=" + videoId + "\ntitle: " + videoTitle + "\nactivity: " + videoPrompt + "\n```\n\n";
      await expect(readingInput).toHaveValue(richText + addition);
      richText = (richText + addition).trim();
      await readingInput.fill(richText);
      await expect(preview.getByText(videoTitle, { exact: true })).toBeVisible();
      await expect(preview.getByRole("button", { name: "Load video" })).toBeVisible();
      await expect(preview.locator("iframe")).toHaveCount(0);
      await videoFitsReading(preview);
      await expect(preview.getByRole("link", { name: "Watch on YouTube (external link)" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=" + videoId);
      const downloadPromise = staff.waitForEvent("download");
      await readingEditor.getByRole("button", { name: "Export .md" }).click();
      expect((await downloadPromise).suggestedFilename()).toBe("reading-text-1.md");
      await panel.getByRole("button", { name: "Add reading section", exact: true }).click();
      await panel.getByLabel("Reading title 2").fill("Second concept");
      await panel.getByLabel("Reading text 2", { exact: true }).fill("Practice the second concept.");
      await panel.getByRole("button", { name: "Add runnable example" }).click();
      await panel.getByLabel("Example title 1").fill("Example one");
      await panel.getByLabel("Example explanation 1", { exact: true }).fill("Run this example and inspect the heading.");
      await panel.getByLabel("Example 1 HTML").fill("<h1>First example</h1>");
      await panel.getByRole("button", { name: "Add runnable example" }).click();
      await panel.getByLabel("Example title 2").fill("Example two");
      await panel.getByLabel("Example explanation 2", { exact: true }).fill("Inspect another independent example.");
      await panel.getByLabel("Example 2 HTML").fill("<h2>Second example</h2>");
      await panel.getByRole("button", { name: "Add test criterion" }).click();
      await panel.getByLabel("Test criterion 1").fill("The heading appears.");
      for (let i = 0; i < 5; i++) {
        const question = panel.locator("details").nth(i);
        await question.getByLabel("Concept", { exact: true }).fill("Concept " + (i + 1));
        await question.getByLabel("Question", { exact: true }).fill("Synthetic question " + (i + 1));
        for (let j = 0; j < 4; j++) await question.getByLabel("Option " + (j + 1), { exact: true }).fill("Choice " + (j + 1));
        await question.getByLabel("Explanation after submission").fill("Explanation " + (i + 1));
      }
      await panel.getByRole("checkbox", { name: /I reviewed this lesson/ }).check();
      await panel.getByRole("button", { name: "Save reviewed library version" }).click();
      await expect(panel.getByLabel("Shared lesson version")).toBeVisible();
      // Library alone is not student-facing.
      const unpublished = await request.get(path(A), { headers: tokenHeader(tokenA) });
      expect(unpublished.ok()).toBeTruthy();
      expect((await unpublished.json()).lesson).toBeNull();
      const now = Date.now();
      for (const [section, start, readiness, practice] of [["A", -600000, 3600000, 7200000], ["B", 3600000, 7200000, 10800000]] as const) {
        const checkbox = panel.getByRole("checkbox", { name: "ILH-CI · " + section, exact: true });
        await checkbox.check();
        const target = checkbox.locator("..").locator("..");
        await target.getByLabel("Approved destination week").selectOption(WEEK);
        await target.getByLabel("Opens", { exact: true }).fill(localTime(now + start));
        await target.getByLabel("Readiness closes", { exact: true }).fill(localTime(now + readiness));
        await target.getByLabel("Practice closes", { exact: true }).fill(localTime(now + practice));
      }
      await panel.getByRole("checkbox", { name: /I reviewed the shared lesson/ }).check();
      await expect(panel.getByRole("button", { name: "Publish to 2 selected classes" })).toBeEnabled();
      await noHorizontalOverflow(staff);
      await panel.getByRole("button", { name: "Publish to 2 selected classes" }).click();
      await expect(panel.getByText("Current roster", { exact: true })).toBeVisible();

      const aResponse = await request.get(path(A), { headers: tokenHeader(tokenA) });
      expect(aResponse.ok()).toBeTruthy();
      expect(aResponse.headers()["cache-control"]).toContain("no-store");
      const aDetail = await aResponse.json();
      expect(aDetail.lesson.content.reading[0].text).toBe(richText);
      expect(aDetail.lesson.content.questions[0]).not.toHaveProperty("correct");
      expect(aDetail.lesson.content.questions[0]).not.toHaveProperty("explanation");
      expect((await request.get(path(B), { headers: tokenHeader(tokenA) })).status()).toBe(404);
      expect((await request.get(path(A), { headers: tokenHeader(tokenB) })).status()).toBe(404);
      expect((await request.get(path(A))).status()).toBe(401);
      expect((await request.get(API + "/manage/offerings/" + A + "/learning-hub", { headers: tokenHeader(tokenA) })).status()).toBe(403);

      const mobile = await studentA.newPage();
      await mobile.setViewportSize({ width: 375, height: 850 });
      await openLearning(mobile, A);
      await expect(mobile.getByRole("heading", { name: "Synthetic mobile HTML lesson" })).toBeVisible();
      const focus = mobile.locator('[data-learning-focus="true"]');
      await expect(focus).toBeVisible();
      await expect(mobile.getByRole("navigation", { name: "Primary mobile navigation" })).toHaveCount(0);
      await noHorizontalOverflow(mobile);
      await mobile.getByRole("button", { name: "Exit Focus Mode" }).click();
      await expect(mobile.locator('[data-learning-focus="false"]')).toBeVisible();
      await expect(mobile.getByRole("navigation", { name: "Primary mobile navigation" })).toBeVisible();
      await mobile.getByRole("button", { name: "Enter Focus Mode" }).click();
      await expect(focus).toBeVisible();
      for (const width of [320, 768, 1280, 375]) {
        await mobile.setViewportSize({ width, height: 850 });
        await noHorizontalOverflow(mobile);
        await expect(mobile.getByRole("button", { name: "Exit Focus Mode" })).toBeVisible();
        if (width === 1280) {
          await expect(mobile.getByAltText("DSE-PMS", { exact: true })).toHaveCount(0);
          await mobile.getByRole("button", { name: "Exit Focus Mode" }).click();
          // The desktop sidebar is restored, even if its saved state is collapsed.
          await expect(mobile.getByAltText("DSE-PMS", { exact: true })).toHaveCount(1);
          await mobile.getByRole("button", { name: "Enter Focus Mode" }).click();
        }
      }
      await mobile.getByRole("link", { name: "Next: Week 2" }).click();
      await expect(mobile).toHaveURL(/\/learning\/ilh-ci-week-2$/);
      await expect(mobile.getByText(/not published or not open/)).toBeVisible();
      await mobile.getByRole("link", { name: "Previous: Week 1" }).click();
      await expect(mobile.getByRole("heading", { name: "Synthetic mobile HTML lesson" })).toBeVisible();
      await mobile.getByRole("link", { name: "All weeks" }).click();
      await expect(mobile.getByRole("link", { name: /Week 2.*Synthetic CSS foundations/ })).toBeVisible();
      await expect(mobile.getByRole("navigation", { name: "Primary mobile navigation" })).toBeVisible();
      await expect(mobile.getByRole("button", { name: "Enter Focus Mode" })).toHaveCount(0);
      await mobile.getByRole("link", { name: /Week 1.*Synthetic HTML foundations/ }).click();
      await expect(mobile.getByRole("heading", { name: "Synthetic mobile HTML lesson" })).toBeVisible();
      await expect(mobile.getByRole("heading", { name: "Understand headings" })).toBeVisible();
      const rich = mobile.getByRole("region", { name: "Read", exact: true });
      await expect(rich.getByText("Reading 1 of 2")).toBeVisible();
      await expect(rich.getByRole("complementary", { name: "khmer" })).toHaveAttribute("lang", "km");
      await expect(rich.getByRole("list", { name: "Process diagram" })).toContainText("Browser");
      const lessonNav = mobile.getByRole("navigation", { name: "Lesson sections" });
      for (const mode of ["light", "dark"] as const) {
        await mobile.emulateMedia({ colorScheme: mode });
        await expect(mobile.locator("html")).toHaveClass(new RegExp("\\b" + mode + "\\b"));
        for (const width of [320, 375, 768, 1280]) {
          await mobile.setViewportSize({ width, height: 850 });
          await noHorizontalOverflow(mobile);
          await expect.poll(() => lessonNav.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
        }
      }
      await mobile.setViewportSize({ width: 375, height: 850 });
      await rich.getByRole("button", { name: "Next reading" }).click();
      await expect(rich.getByRole("heading", { name: "Second concept" })).toBeVisible();
      await rich.getByRole("button", { name: "Previous reading" }).click();
      await expect(rich.getByRole("heading", { name: "Semantic headings" })).toBeVisible();
      await expect(rich.getByRole("heading", { name: "Example", exact: true })).toBeVisible();
      await expect(rich.getByRole("heading", { name: "Chapter end", exact: true })).toBeVisible();
      await expect(rich.getByText("The complete chapter is preserved.", { exact: true })).toBeVisible();
      await expect(rich.locator("strong").filter({ hasText: "semantic heading" })).toBeVisible();
      await expect(rich.locator("mark")).toHaveText("structure");
      await expect(rich.getByRole("table")).toBeVisible();
      await expect(rich.getByRole("complementary", { name: "tip" })).toContainText("សូមចងចាំ HTML");
      await mobile.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await rich.getByRole("button", { name: "Copy html code" }).click();
      await expect(rich.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
      expect(await mobile.evaluate(() => navigator.clipboard.readText())).toBe("<h1>My title</h1>");
      const lessonMain = mobile.getByRole("main", { name: "Weekly lesson content" });
      await expect.poll(() => lessonMain.evaluate(e => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
      await mobile.getByRole("button", { name: "Next reading" }).scrollIntoViewIfNeeded();
      await expect.poll(() => lessonMain.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
      await expect(rich.locator("pre code")).toHaveText("<h1>My title</h1>");
      await expect(rich.getByRole("link", { name: "Guide" })).toHaveAttribute("href", "https://example.com/guide");
      await expect(rich.locator("img")).toHaveCount(0);
      await expect(rich.getByRole("link", { name: "Unsafe" })).toHaveCount(0);
      // Mock only the provider iframe: CI does not rely on third-party network or real media.
      await expect(rich.locator("iframe")).toHaveCount(0);
      await videoFitsReading(rich);
      let providerLoads = 0;
      await mobile.route("https://www.youtube-nocookie.com/**", async route => {
        providerLoads++;
        await route.fulfill({ contentType: "text/html", body: "<p>Mock YouTube player</p>" });
      });
      await rich.getByRole("button", { name: "Load video" }).click();
      const videoFrame = rich.locator("iframe");
      await expect(videoFrame).toHaveAttribute("src", videoUrl);
      await expect(videoFrame).toHaveAttribute("title", videoTitle);
      await expect(videoFrame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
      await expect(videoFrame).toHaveAttribute("referrerpolicy", "origin");
      await expect(rich.frameLocator("iframe").getByText("Mock YouTube player")).toBeVisible();
      expect(providerLoads).toBe(1);
      for (const width of [320, 375, 390, 430, 768, 1280]) {
        await mobile.setViewportSize({ width, height: 850 });
        await videoFitsReading(rich);
        await noHorizontalOverflow(mobile);
      }
      await mobile.setViewportSize({ width: 375, height: 850 });

      await noHorizontalOverflow(mobile);
      await mobile.getByRole("button", { name: "Next reading" }).click();
      await mobile.getByRole("button", { name: "Continue to Try" }).click();
      await mobile.getByRole("button", { name: "Run code" }).click();
      await expect(mobile.frameLocator('iframe[title="Isolated practice preview"]').getByText("First example")).toBeVisible();
      await mobile.getByLabel("Choose an example").selectOption("1");
      await mobile.getByLabel("HTML editor").fill("<h2>Edited second example</h2>");
      await mobile.getByRole("button", { name: "Exit Focus Mode" }).click();
      await expect(mobile.getByLabel("HTML editor")).toHaveValue("<h2>Edited second example</h2>");
      await mobile.getByRole("button", { name: "Enter Focus Mode" }).click();
      await expect(mobile.getByLabel("HTML editor")).toHaveValue("<h2>Edited second example</h2>");
      await mobile.getByRole("button", { name: "Run code" }).click();
      await expect(mobile.frameLocator('iframe[title="Isolated practice preview"]').getByText("Edited second example")).toBeVisible();
      await mobile.getByLabel("Choose an example").selectOption("0");
      await expect(mobile.getByLabel("HTML editor")).toHaveValue("<h1>First example</h1>");
      await lessonNav.getByRole("button", { name: /Lab/ }).click();
      await expect(mobile.getByLabel("HTML editor")).toHaveValue("<main><h1>My page</h1></main>");
      await mobile.getByRole("checkbox", { name: "The heading appears." }).check();
      await expect(mobile.getByText("1 of 1 checks marked")).toBeVisible();
      await expect(mobile.getByRole("button", { name: "Submit final practice" })).toBeDisabled();
      await mobile.getByRole("button", { name: "Go to Quiz" }).click();
      await expect(mobile.getByRole("button", { name: "Submit quiz" })).toBeDisabled();
      for (let i = 0; i < 5; i++) {
        const group = mobile.locator("fieldset").filter({ hasText: "Synthetic question " + (i + 1) });
        await expect(group).toHaveCount(1);
        await group.getByRole("radio", { name: "Choice 1", exact: true }).check();
        if (i < 4) await mobile.getByRole("button", { name: "Next question" }).click();
      }
      await mobile.getByRole("button", { name: "Previous question" }).click();
      await expect(mobile.getByRole("radio", { name: "Choice 1", exact: true })).toBeChecked();
      await mobile.getByRole("button", { name: "Next question" }).click();
      await mobile.getByRole("button", { name: "Submit quiz" }).click();
      await expect(mobile.getByText("Recorded: 5/5", { exact: true })).toBeVisible();
      await mobile.getByRole("button", { name: "Continue to Lab" }).click();
      await mobile.getByLabel("HTML editor").fill('<h1>My heading</h1><p id="security">Checking</p>');
      await mobile.getByRole("button", { name: "JS", exact: true }).click();
      await mobile.getByLabel("JS editor").fill(`let result = "unsafe"; try { parent.document.body; } catch { result = "parent blocked"; }
        fetch("http://127.0.0.1:4000/health").then(() => { document.querySelector("#security").textContent = result + " / network allowed"; }).catch(() => { document.querySelector("#security").textContent = result + " / network blocked"; });`);
      const iframe = mobile.locator('iframe[title="Isolated practice preview"]');
      await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
      await mobile.getByRole("button", { name: "Run code" }).click();
      await expect(mobile.frameLocator('iframe[title="Isolated practice preview"]').getByText("parent blocked / network blocked")).toBeVisible();
      await mobile.getByLabel("Reflection", { exact: true }).fill("I used a semantic heading.");
      await noHorizontalOverflow(mobile);
      await mobile.getByRole("button", { name: "Submit final practice" }).click();
      await expect(mobile.getByText("Practice submitted", { exact: true })).toBeVisible();
      await mobile.reload();
      await expect(mobile).toHaveURL(/\/learning\/ilh-ci-week$/);
      await mobile.getByRole("button", { name: /Quiz.*Saved quiz/ }).click();
      await expect(mobile.getByText("Recorded: 5/5", { exact: true })).toBeVisible();
      await mobile.getByRole("button", { name: "Continue to Lab" }).click();
      await expect(mobile.getByText("Practice submitted", { exact: true })).toBeVisible();

      const other = await studentB.newPage();
      await other.setViewportSize({ width: 375, height: 850 });
      await openLearning(other, B);
      await expect(other.getByText(/not published or not open/)).toBeVisible();
      const blocked = await studentB.newPage();
      await blocked.goto("/portal/courses/" + A + "/learning/" + WEEK);
      await expect(blocked.getByText("Enrolled course not found", { exact: false })).toBeVisible();
      await expect(blocked.getByRole("heading", { name: "Synthetic mobile HTML lesson" })).toHaveCount(0);
      await blocked.goto("/portal/courses/" + B + "/learning/unknown-week");
      await expect(blocked.getByText("This weekly lesson is unavailable for your course.")).toBeVisible();
      await blocked.close();
      const bDetail = await request.get(path(B), { headers: tokenHeader(tokenB) });
      expect((await bDetail.json()).lesson).toBeNull();

      await panel.getByRole("button", { name: "Refresh roster" }).click();
      const rowA = panel.getByRole("row").filter({ hasText: "Synthetic student A" });
      await expect(rowA).toContainText("5/5");
      await expect(panel.getByText("100%", { exact: true })).toBeVisible();
      await rowA.getByRole("button", { name: "Review", exact: true }).click();
      await expect(panel.getByText("I used a semantic heading.")).toBeVisible();
      await panel.getByLabel("Formative feedback (visible to student, recorded once)").fill("Good semantic heading.");
      await panel.getByRole("button", { name: "Record feedback" }).click();
      await expect(panel.getByText("Good semantic heading.", { exact: false })).toBeVisible();
      await mobile.getByRole("button", { name: "Reload saved progress" }).click();
      await mobile.getByRole("button", { name: /Lab.*Submission saved/ }).click();
      await expect(mobile.getByText("Lecturer feedback: Good semantic heading.")).toBeVisible();
      await staff.getByLabel("Course section").selectOption(B);
      const rowB = panel.getByRole("row").filter({ hasText: "Synthetic student B" });
      await expect(rowB).toContainText("Not submitted");
      await expect(panel.getByText("No responses", { exact: true })).toHaveCount(5);
      await expect(panel.getByRole("row").filter({ hasText: "Synthetic student A" })).toHaveCount(0);
      await noHorizontalOverflow(staff);

      // Exercise the actual HTTP envelope with all twelve allowed long sections, including UTF-8.
      // The new immutable library version stays unpublished; the earlier class publication must remain unchanged.
      const libraryPath = API + "/manage/offerings/" + A + "/learning-hub/library";
      const lecturerHeaders = tokenHeader(process.env.BROWSER_SMOKE_LECTURER_TOKEN!);
      const firstVersion = await request.get(API + "/manage/offerings/" + A + "/learning-hub", { headers: lecturerHeaders });
      expect(firstVersion.ok()).toBeTruthy();
      const libraryIndex = await firstVersion.json();
      const version = libraryIndex.library.find((v: { weekId: string; version: number }) => v.weekId === WEEK && v.version === 1);
      expect(version).toBeDefined();
      const detailResponse = await request.get(libraryPath + "/" + version.id, { headers: lecturerHeaders });
      expect(detailResponse.ok()).toBeTruthy();
      const libraryDetail = await detailResponse.json();
      const reading = Array.from({ length: 12 }, (_, i) => ({ title: "Long reading " + (i + 1), text: (i % 2 ? "ក" : "x").repeat(12000) }));
      const input = { weekId: WEEK, expectedVersion: 1, reviewed: true, content: { ...libraryDetail.content, reading } };
      expect(Buffer.byteLength(JSON.stringify(input), "utf8")).toBeGreaterThan(100 * 1024);
      expect((await request.post(libraryPath, { data: input })).status()).toBe(401);
      expect((await request.post(libraryPath, { headers: tokenHeader(tokenA), data: input })).status()).toBe(403);
      const created = await request.post(libraryPath, { headers: lecturerHeaders, data: input });
      expect(created.status()).toBe(201);
      const createdVersion = await created.json();
      const saved = await request.get(libraryPath + "/" + createdVersion.id, { headers: lecturerHeaders });
      expect(saved.ok()).toBeTruthy();
      expect((await saved.json()).content.reading).toEqual(reading);
      const stillPublished = await request.get(path(A), { headers: tokenHeader(tokenA) });
      expect((await stillPublished.json()).lesson.content.reading[0].text).toBe(richText);
      const oversized = { excessive: "x".repeat(4 * 1024 * 1024) };
      expect((await request.post(libraryPath, { headers: lecturerHeaders, data: oversized })).status()).toBe(413);
      expect((await request.post(API + "/manage/offerings/" + A + "/learning-hub/publications", { headers: lecturerHeaders, data: input })).status()).toBe(413);
    } finally {
      await lecturer.close(); await studentA.close(); await studentB.close();
    }
  });
});
