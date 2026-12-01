import { describe, expect, test } from "bun:test";

describe("locked CourseSpec assessment inspection", () => {
  test("group and inactive disclosures use the existing safe View label contract", async () => {
    const assessment = await Bun.file(new URL("./assessment-section.tsx", import.meta.url)).text();
    const boundary = await Bun.file(new URL("./course-spec-readonly-boundary.tsx", import.meta.url)).text();
    expect(boundary).toContain('control.getAttribute("aria-label")');
    expect(boundary).toContain("|view|");
    expect(assessment).toContain('aria-expanded={showInactive} aria-label={`View inactive assessment records (');
    expect(assessment).toContain('aria-expanded={isExpanded} aria-label={`View ${group.code}');
  });
});
