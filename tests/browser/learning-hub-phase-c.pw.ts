import { expect, test, type Page } from "@playwright/test";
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
      await staff.setViewportSize({ width: 375, height: 850 });
      await staff.goto("/course-delivery");
      await staff.getByLabel("Course section").selectOption(A);
      const panel = staff.locator("section").filter({ has: staff.getByRole("heading", { name: "Interactive Learning Hub", exact: true }) }).last();
      await panel.getByRole("button", { name: "Create library version" }).click();
      await panel.getByLabel("Lesson title").fill("Synthetic mobile HTML lesson");
      await panel.getByLabel("Preparation / concept explanation").fill("Recognize HTML headings and structure.");
      await panel.getByLabel("In-class activities").fill("Implement the starter markup.");
      await panel.getByLabel("Practical challenge and after-class instructions").fill("Write a heading and explain it.");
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
      await mobile.getByRole("link", { name: "Next: Week 2" }).click();
      await expect(mobile).toHaveURL(/\/learning\/ilh-ci-week-2$/);
      await expect(mobile.getByText(/not published or not open/)).toBeVisible();
      await mobile.getByRole("link", { name: "Previous: Week 1" }).click();
      await expect(mobile.getByRole("heading", { name: "Synthetic mobile HTML lesson" })).toBeVisible();
      await mobile.getByRole("link", { name: "All weeks" }).click();
      await expect(mobile.getByRole("link", { name: /Week 2.*Synthetic CSS foundations/ })).toBeVisible();
      await mobile.getByRole("link", { name: /Week 1.*Synthetic HTML foundations/ }).click();
      await expect(mobile.getByRole("heading", { name: "Synthetic mobile HTML lesson" })).toBeVisible();
      await expect(mobile.getByRole("button", { name: "Submit readiness" })).toBeDisabled();
      for (const group of await mobile.locator("fieldset").filter({ hasText: "Synthetic question" }).all()) {
        await group.getByRole("radio", { name: "Choice 1", exact: true }).check();
      }
      await mobile.getByRole("button", { name: "Submit readiness" }).click();
      await expect(mobile.getByText("Recorded: 5/5", { exact: true })).toBeVisible();
      await mobile.getByRole("button", { name: "During class" }).click();
      await mobile.getByLabel("HTML editor").fill('<h1>My heading</h1><p id="security">Checking</p>');
      await mobile.getByRole("button", { name: "JS", exact: true }).click();
      await mobile.getByLabel("JS editor").fill(`let result = "unsafe"; try { parent.document.body; } catch { result = "parent blocked"; }
        fetch("http://127.0.0.1:4000/health").then(() => { document.querySelector("#security").textContent = result + " / network allowed"; }).catch(() => { document.querySelector("#security").textContent = result + " / network blocked"; });`);
      const iframe = mobile.locator('iframe[title="Isolated practice preview"]');
      await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
      await mobile.getByRole("button", { name: "Run code" }).click();
      await expect(mobile.frameLocator('iframe[title="Isolated practice preview"]').getByText("parent blocked / network blocked")).toBeVisible();
      await mobile.getByRole("button", { name: "After class" }).click();
      await mobile.getByLabel("Reflection", { exact: true }).fill("I used a semantic heading.");
      await noHorizontalOverflow(mobile);
      await mobile.getByRole("button", { name: "Submit final practice" }).click();
      await expect(mobile.getByText("Practice submitted", { exact: true })).toBeVisible();
      await mobile.reload();
      await expect(mobile).toHaveURL(/\/learning\/ilh-ci-week$/);
      await expect(mobile.getByText("Recorded: 5/5", { exact: true })).toBeVisible();
      await mobile.getByRole("button", { name: "After class" }).click();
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
      await mobile.getByRole("button", { name: "After class" }).click();
      await expect(mobile.getByText("Lecturer feedback: Good semantic heading.")).toBeVisible();
      await staff.getByLabel("Course section").selectOption(B);
      const rowB = panel.getByRole("row").filter({ hasText: "Synthetic student B" });
      await expect(rowB).toContainText("Not submitted");
      await expect(panel.getByText("No responses", { exact: true })).toHaveCount(5);
      await expect(panel.getByRole("row").filter({ hasText: "Synthetic student A" })).toHaveCount(0);
      await noHorizontalOverflow(staff);
    } finally {
      await lecturer.close(); await studentA.close(); await studentB.close();
    }
  });
});
