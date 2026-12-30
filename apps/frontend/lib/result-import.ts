import type { CourseDeliveryResultRow, ImportAssessmentDraftsInput } from "@dse-pms/shared-types";

const header = ["offering_id", "assessment_id", "enrollment_id", "student_code", "student_name", "score", "max_score"];
export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_IMPORT_ROWS = 250;
type Scope = { offeringId: string; assessmentId: string; roster: CourseDeliveryResultRow[] };
type Preview = { errors: string[]; skipped: number; rows: { enrollmentId: string; studentName: string; score: number }[]; input: ImportAssessmentDraftsInput | null };
const safeCell = (value: string) => /^[\s]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
const quote = (value: string) => '"' + value.replaceAll('"', '""') + '"';
const hasMark = (r: CourseDeliveryResultRow) => r.score !== null || r.maxScore !== null || Boolean(r.publishedAt || r.finalizedAt) || r.criterionScores.length > 0;

export function createResultTemplate(scope: Scope): string {
  const maxima = new Set(scope.roster.filter(hasMark).map(r => r.maxScore));
  const maximum = maxima.size === 1 ? ([...maxima][0] ?? null) : null;
  return "\uFEFF" + [header, ...scope.roster.filter(r => !hasMark(r)).map(r => [
    scope.offeringId, scope.assessmentId, r.enrollmentId, safeCell(r.studentCode ?? ""), safeCell(r.studentName), "", maximum === null ? "" : String(maximum),
  ])].map(row => row.map(quote).join(",")).join("\r\n");
}

function readCsv(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, "");
  const result: string[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  const pushField = () => { row.push(field); field = ""; closed = false; };
  const pushRow = () => { pushField(); if (row.some(v => v.trim() !== "")) result.push(row); row = []; if (result.length > MAX_IMPORT_ROWS + 1) throw new Error("Too many rows (maximum 250 students)."); };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else field += ch;
    } else if (ch === ",") pushField();
    else if (ch === "\r" || ch === "\n") { if (ch === "\r" && text[i + 1] === "\n") i++; pushRow(); }
    else if (ch === '"' && !field && !closed) quoted = true;
    else if (ch === '"' || closed) throw new Error("Malformed CSV quoting.");
    else field += ch;
  }
  if (quoted) throw new Error("Unclosed CSV quote.");
  if (field || row.length || closed) pushRow();
  return result;
}
function decimal(value: string): number | null {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function previewResultImport(text: string, scope: Scope): Preview {
  const out: Preview = { errors: [], skipped: 0, rows: [], input: null };
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) { out.errors.push("File exceeds 1 MB."); return out; }
  let records: string[][];
  try { records = readCsv(text); } catch (e) { out.errors.push(e instanceof Error ? e.message : "Invalid CSV."); return out; }
  const headings = records[0];
  if (!headings || headings.length !== header.length || headings.some((v, i) => v !== header[i])) { out.errors.push("Use the downloaded template without changing the column headers."); return out; }
  const roster = new Map(scope.roster.map(r => [r.enrollmentId, r]));
  const seen = new Set<string>();
  let maximum: number | null = null;
  for (const [index, record] of records.slice(1).entries()) {
    const i = index + 1;
    const fail = (message: string) => out.errors.push("Row " + (i + 1) + ": " + message);
    if (record.length !== header.length) { fail("Incorrect number of columns."); continue; }
    const [offering, assessment, enrollment, , , rawScore, rawMax] = record;
    if (offering === undefined || assessment === undefined || enrollment === undefined || rawScore === undefined || rawMax === undefined) { fail("Missing columns."); continue; }
    if (offering !== scope.offeringId || assessment !== scope.assessmentId) { fail("Wrong offering or assessment."); continue; }
    if (seen.has(enrollment)) { fail("Duplicate enrollment."); continue; }
    seen.add(enrollment);
    const student = roster.get(enrollment);
    if (!student) { fail("Enrollment is not in this roster."); continue; }
    if (!rawScore.trim()) { out.skipped++; continue; }
    if (hasMark(student)) { fail("An existing mark cannot be overwritten."); continue; }
    const score = decimal(rawScore.trim()), max = decimal(rawMax.trim());
    if (score === null || max === null || max <= 0 || score > max) { fail("Enter numeric marks from zero through a positive maximum."); continue; }
    if (maximum !== null && maximum !== max) { fail("All imported rows must use the same maximum."); continue; }
    maximum = max;
    out.rows.push({ enrollmentId: enrollment, studentName: student.studentName, score });
  }
  if (maximum !== null && scope.roster.some(r => hasMark(r) && r.maxScore !== maximum)) out.errors.push("Maximum must match existing marks for this assessment.");
  if (!out.rows.length && !out.errors.length) out.errors.push("No marks were entered.");
  if (!out.errors.length && maximum !== null) out.input = { offeringId: scope.offeringId, assessmentItemId: scope.assessmentId, maxScore: maximum, rows: out.rows.map(({ enrollmentId, score }) => ({ enrollmentId, score })) };
  return out;
}
