import { describe, expect, test } from "bun:test";
import { canShowLearningHubPilot, makePracticePreview, scorePractice } from "./learning-hub-pilot";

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
