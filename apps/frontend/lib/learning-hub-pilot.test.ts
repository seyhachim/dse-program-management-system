import { describe, expect, test } from "bun:test";
import { canShowLearningHubPilot, isLearningFocusRoute, learningHubIndexHref, learningHubWeekHref, lessonReadingBlocks, lessonPracticeChecks, lessonStageText, makePracticePreview, resolveLearningHubWeek, scorePractice } from "./learning-hub-pilot";

const course = { offeringId: "pilot", code: "WEF201", lifecycle: "current" as const, specAvailable: true, weeks: [{ id: "week-1", week: 1, topic: "Topic", cloCodes: [], learningOutcomes: [], activities: [] }] };
describe("learning hub pilot", () => {
  test("requires explicit offering opt-in, current WEF201, and published weeks", () => {
    expect(canShowLearningHubPilot(course)).toBe(false);
    expect(canShowLearningHubPilot(course, "other")).toBe(false);
    expect(canShowLearningHubPilot({ ...course, code: "TSA301" }, "pilot")).toBe(false);
    expect(canShowLearningHubPilot({ ...course, lifecycle: "historical" }, "pilot")).toBe(false);
    expect(canShowLearningHubPilot({ ...course, specAvailable: false }, "pilot")).toBe(false);
    expect(canShowLearningHubPilot({ ...course, weeks: [] }, "pilot")).toBe(false);
    expect(canShowLearningHubPilot(course, "pilot")).toBe(true);
    expect(canShowLearningHubPilot(course, "other,pilot")).toBe(true);
    expect(canShowLearningHubPilot(course, "*")).toBe(true);
    expect(canShowLearningHubPilot({ ...course, code: "TSA301" }, "*")).toBe(false);
  });
  test("focus layout is limited to enabled dedicated weekly routes", () => {
    expect(isLearningFocusRoute("/portal/courses/pilot/learning/week-1", "pilot")).toBe(true);
    expect(isLearningFocusRoute("/portal/courses/pilot/learning/week-1", "pilot,other")).toBe(true);
    expect(isLearningFocusRoute("/portal/courses/pilot/learning/week-1")).toBe(false);
    expect(isLearningFocusRoute("/portal/courses/real/learning/week-1", "pilot")).toBe(false);
    expect(isLearningFocusRoute("/portal/courses/pilot", "pilot")).toBe(false);
    expect(isLearningFocusRoute("/portal/courses/pilot/learning/week-1/edit", "pilot")).toBe(false);
    expect(isLearningFocusRoute("/course-delivery", "pilot")).toBe(false);
  });
  test("builds dedicated week URLs and resolves only approved, enabled weeks", () => {
    const first = course.weeks[0]!;
    const second = { ...first, id: "week-2", week: 2 };
    const twoWeeks = { ...course, weeks: [...course.weeks, second] };
    expect(learningHubIndexHref("pilot")).toBe("/portal/courses/pilot?tab=learning");
    expect(learningHubWeekHref("pilot", "week-2")).toBe("/portal/courses/pilot/learning/week-2");
    expect(learningHubWeekHref("class/one", "week?two")).toBe("/portal/courses/class%2Fone/learning/week%3Ftwo");
    expect(resolveLearningHubWeek(twoWeeks, "week-1", "other")).toBeNull();
    expect(resolveLearningHubWeek(twoWeeks, "unknown", "pilot")).toBeNull();
    expect(resolveLearningHubWeek(twoWeeks, "week-1", "pilot")).toEqual({ week: first, previous: null, next: second });
    expect(resolveLearningHubWeek(twoWeeks, "week-2", "pilot")).toEqual({ week: second, previous: first, next: null });
  });
  test("adapts legacy lesson stages without mutating source and prefers structured blocks", () => {
    const preparation = "BEFORE CLASS — 60 minutes\n\n1. Functions\n2. DOM";
    expect(lessonStageText(preparation)).toBe("1. Functions\n2. DOM");
    expect(lessonReadingBlocks({ preparation }).map(b => b.text)).toEqual(["1. Functions", "2. DOM"]);
    expect(lessonReadingBlocks({ preparation, reading: [{ title: "Concept", text: "Explanation" }] })).toEqual([{ title: "Concept", text: "Explanation" }]);
    expect(lessonPracticeChecks({ task: "Test these cases: add; delete; zero tasks." })).toEqual(["add", "delete", "zero tasks."]);
    expect(lessonPracticeChecks({ task: "Old task", checks: ["One result"] })).toEqual(["One result"]);
    expect(lessonPracticeChecks({ task: "Old task" })).toEqual([]);
  });
  test("uses restrictive resource policies and escapes closing tags in CSS and JS", () => {
    const preview = makePracticePreview("<h1>Practice</h1>", "</STYLE><p>test", 'const s = "</script>";');
    expect(preview).toContain("default-src 'none'");
    expect(preview).toContain("connect-src 'none'");
    expect(preview).toContain("form-action 'none'");
    expect(preview).toContain("<\\/style>");
    expect(preview).toContain("<\\/script>");
    expect(preview).toContain("<h1>Practice</h1>");
  });
  test("distinguishes incomplete self-check from a zero score", () => {
    expect(scorePractice([null, 1, 2, 0, 1])).toBeNull();
    expect(scorePractice([0, 1, 2, 0, 1])).toBe(5);
    expect(scorePractice([1, 0, 0, 1, 0])).toBe(0);
    expect(scorePractice([0, 1])).toBeNull();
    expect(scorePractice([3, 1, 2, 0, 1])).toBeNull();
  });
});
