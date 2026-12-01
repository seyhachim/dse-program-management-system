import { assessmentSltHours, assessmentTotalWeight, type AssessmentForm } from "./assessment-model";

export const TSA301_PILOT_COURSE_ID = "cfacd7f3-5a0d-4162-9723-ba7d2b2ccfc0";

const definitions = [
  { code: "A1", title: "Individual Practical Portfolio", components: ["A1.1", "A1.2", "A1.3", "A1.4"] },
  { code: "A2", title: "Midterm Written Examination", components: ["A2"] },
  { code: "A3", title: "Project Progress & Development", components: ["A3.1", "A3.2", "A3.3"] },
  { code: "A4", title: "Final Project & Individual Defence", components: ["A4.1", "A4.2"] },
  { code: "A5", title: "Final Written Examination", components: ["A5"] },
];

export type IndexedAssessment = { assessment: AssessmentForm; index: number };
export type AssessmentDisplayGroup = {
  code: string;
  title: string;
  items: IndexedAssessment[];
  weight: number;
  slt: number;
  incompleteSlt: boolean;
  cloCodes: string[];
  weeks: string[];
  incompleteSchedule: boolean;
};

/**
 * Presentation-only pilot. Never creates a parent assessment or alters the
 * input records. Fall back to the ordinary list for incomplete, ambiguous
 * or changed assessment plans. Original indices remain the mutation targets.
 */
export function tsa301AssessmentGroups(
  courseId: string,
  value: AssessmentForm[],
): AssessmentDisplayGroup[] | null {
  if (courseId !== TSA301_PILOT_COURSE_ID) return null;
  const active = value.map((assessment, index) => ({ assessment, index }))
    .filter(({ assessment }) => assessment.status === "active");
  const expected = definitions.flatMap((group) => group.components);
  if (active.length !== expected.length) return null;
  const byCode = new Map<string, IndexedAssessment>();
  for (const entry of active) {
    const code = entry.assessment.name.match(/^(A[1-5](?:\.[1-4])?)\s+—\s+\S/)?.[1];
    if (!code || !expected.includes(code) || byCode.has(code)) return null;
    byCode.set(code, entry);
  }
  return definitions.map(({ code, title, components }) => {
    const items = components.map((component) => byCode.get(component)!);
    const assessments = items.map(({ assessment }) => assessment);
    return {
      code, title, items,
      weight: assessmentTotalWeight(assessments),
      slt: assessments.reduce((sum, item) => sum + assessmentSltHours(item), 0),
      incompleteSlt: assessments.some((item) => assessmentSltHours(item) <= 0),
      cloCodes: [...new Set(assessments.flatMap((item) => item.cloCodes))].sort(),
      weeks: [...new Set(assessments.map((item) => item.dueWeek).filter(Boolean))].sort((a, b) => Number(a) - Number(b)),
      incompleteSchedule: assessments.some((item) => !item.dueWeek),
    };
  });
}
