import { describe, expect, test } from "bun:test";
import type { CourseDeliveryResultRow } from "@dse-pms/shared-types";
import { createResultTemplate, previewResultImport } from "./result-import";
const student = (id: string, name: string, score: number | null = null): CourseDeliveryResultRow => ({ enrollmentId: id, studentId: id, studentCode: id, studentName: name, score, maxScore: score === null ? null : 20, feedback: "", publishedAt: null, finalizedAt: null, criterionScores: [] });
const scope = { offeringId: "offering", assessmentId: "assessment", roster: [student("a", 'សុខ, "A"'), student("b", "=unsafe"), student("c", "Saved", 5)] };
const header = "offering_id,assessment_id,enrollment_id,student_code,student_name,score,max_score";
const csv = (...rows: string[]) => [header, ...rows].join("\r\n");
describe("result import", () => {
  test("template is BOM UTF-8, escapes names and excludes saved marks", () => {
    const template = createResultTemplate(scope);
    expect(template.startsWith("\uFEFF")).toBe(true);
    expect(template).toContain('សុខ, ""A""');
    expect(template).toContain("'=unsafe");
    expect(template).not.toContain('"Saved"');
    expect(previewResultImport(template, scope).skipped).toBe(2);
  });
  test("zero is a mark, blanks skip, roster name is authoritative", () => {
    const result = previewResultImport(csv("offering,assessment,a,a,Wrong,0,20", "offering,assessment,b,b,B,,20"), scope);
    expect(result.errors).toEqual([]);
    expect(result.skipped).toBe(1);
    expect(result.input?.rows).toEqual([{ enrollmentId: "a", score: 0 }]);
    expect(result.rows[0]?.studentName).toBe('សុខ, "A"');
  });
  test("rejects empty or incomplete CSV without throwing", () => {
    for (const source of ["", "offering_id", csv("offering,assessment,a"), csv("offering,assessment,a,a,A,2")]) {
      const result = previewResultImport(source, scope);
      expect(result.input).toBeNull();
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });
  test("rejects mixed maxima, existing marks, wrong context and duplicate rows", () => {
    for (const rows of [
      ["offering,assessment,a,a,A,2,20", "offering,assessment,b,b,B,3,21"],
      ["offering,assessment,c,c,C,2,20"],
      ["wrong,assessment,a,a,A,2,20"],
      ["offering,wrong,a,a,A,2,20"],
      ["offering,assessment,x,x,X,2,20"],
      ["offering,assessment,a,a,A,2,20", "offering,assessment,a,a,A,3,20"],
      ["offering,assessment,a,a,A,2,21"],
      ["offering,assessment,a,a,A,21,20"],
      ["offering,assessment,a,a,A,=1+1,20"],
      ['offering,assessment,a,a,"unterminated,2,20'],
    ]) {
      const result = previewResultImport(csv(...rows), scope);
      expect(result.input).toBeNull();
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });
});
