import { describe, expect, test } from "bun:test";
import { emptyAssessment, toAssessmentPayload } from "./assessment-model";
import { tsa301AssessmentGroups, TSA301_PILOT_COURSE_ID } from "./assessment-plan-presentation";

const components = [
  ["A1.1", 5, 4, 2], ["A1.2", 5, 4, 4], ["A1.3", 5, 5, 5], ["A1.4", 5, 5, 6],
  ["A2", 20, 5, 8], ["A3.1", 5, 4, 10], ["A3.2", 5, 4, 12], ["A3.3", 5, 4, 14],
  ["A4.1", 20, 14, 15], ["A4.2", 10, 4, 15], ["A5", 15, 5, 16],
] as const;

function fixture() {
  return [
    { ...emptyAssessment(), id: "legacy", name: "Old assignment", status: "inactive" as const, weight: "100" },
    ...components.map(([code, weight, slt, week], index) => ({
      ...emptyAssessment(), id: code, name: code + " — Example", weight: String(weight),
      independentSltHours: String(slt), dueWeek: String(week), rubricId: "rubric-" + code,
      cloCodes: ["CLO" + (index % 4 + 1)], instructions: "Original instructions",
    })),
  ];
}

describe("TSA301 assessment plan presentation", () => {
  test("groups eleven active original records into five without modifying the save payload", () => {
    const items = fixture();
    const before = JSON.stringify(toAssessmentPayload(items));
    const groups = tsa301AssessmentGroups(TSA301_PILOT_COURSE_ID, items)!;
    expect(groups.map((group) => group.code)).toEqual(["A1", "A2", "A3", "A4", "A5"]);
    expect(groups.map((group) => group.items.length)).toEqual([4, 1, 3, 2, 1]);
    expect(groups.map((group) => group.weight)).toEqual([20, 20, 15, 30, 15]);
    expect(groups.map((group) => group.slt)).toEqual([18, 5, 12, 18, 5]);
    expect(groups[0]!.cloCodes).toEqual(["CLO1", "CLO2", "CLO3", "CLO4"]);
    expect(groups[0]!.weeks).toEqual(["2", "4", "5", "6"]);
    const entries = groups.flatMap((group) => group.items);
    expect(entries.map(({ assessment }) => assessment.id)).toEqual(components.map(([code]) => code));
    for (const entry of entries) expect(entry.assessment).toBe(items[entry.index]!);
    expect(JSON.stringify(toAssessmentPayload(items))).toBe(before);
  });

  test("does not change grouping for reordered records or original mutation targets", () => {
    const items = fixture().reverse();
    const groups = tsa301AssessmentGroups(TSA301_PILOT_COURSE_ID, items)!;
    expect(groups[0]!.items[0]!.assessment.id).toBe("A1.1");
    for (const entry of groups.flatMap((group) => group.items)) {
      expect(entry.assessment).toBe(items[entry.index]!);
    }
  });

  test("falls back for another course, unknown, missing or duplicate components", () => {
    const items = fixture();
    expect(tsa301AssessmentGroups("another-course", items)).toBeNull();
    expect(tsa301AssessmentGroups(TSA301_PILOT_COURSE_ID, items.slice(0, -1))).toBeNull();
    expect(tsa301AssessmentGroups(TSA301_PILOT_COURSE_ID, [...items, { ...emptyAssessment(), name: "Other" }])).toBeNull();
    const duplicate = items.map((item) => item.id === "A5" ? { ...item, name: "A2 — Copy" } : item);
    expect(tsa301AssessmentGroups(TSA301_PILOT_COURSE_ID, duplicate)).toBeNull();
  });

  test("uses current weights rather than hardcoding the example and flags incomplete SLT and schedule", () => {
    const items = fixture();
    items[1] = { ...items[1]!, weight: "7", independentSltHours: "", dueWeek: "" };
    const group = tsa301AssessmentGroups(TSA301_PILOT_COURSE_ID, items)![0]!;
    expect(group.weight).toBe(22);
    expect(group.slt).toBe(14);
    expect(group.incompleteSlt).toBe(true);
    expect(group.incompleteSchedule).toBe(true);
  });
});
