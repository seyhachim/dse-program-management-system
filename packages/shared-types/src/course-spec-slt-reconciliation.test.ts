import { describe, expect, test } from "bun:test";
import { courseSpecHasWeekAssessment, courseSpecInstructionalWeeks, courseSpecSessionType, courseSpecWeeklyPlanWeekAttention, reconcileCourseSpecSlt, type CourseSpecReadinessClo, type CourseSpecReadinessWeek, type CourseSpecReadinessAssessment } from "./course-spec-authoring-readiness.ts";

const teaching = (hours: number): CourseSpecReadinessWeek => ({
  topic: "Synthetic investigation", cloCodes: ["CLO1"], lectureHours: 2,
  selfStudyHours: hours - 2, lloItems: ["Analyse"], activities: ["Practice"],
  teachingMethodIds: ["method"], assessment: "0",
});
const exam = (topic: string, hours: number): CourseSpecReadinessWeek => ({
  topic, cloCodes: ["CLO1"], otherHours: hours, assessment: "Written task",
});
const clo = (sltHours: number | null): CourseSpecReadinessClo => ({
  code: "CLO1", description: "Analyse", status: "active", mappedPlos: ["PLO1"],
  teachingMethodIds: ["method"], sltHours,
});
const assessment = (physical: number | null, independent: number | null): CourseSpecReadinessAssessment => ({
  status: "active", cloCodes: ["CLO1"], physicalSltHours: physical, onlineSltHours: 0, independentSltHours: independent,
});
describe("Phase 3A.1 synthetic course-shaped reconciliation", () => {
  test("TSA301: written examination titles, zero placeholders and missing allocations", () => {
    const weeks = [...Array.from({length: 14}, () => teaching(8)), exam("Midterm written examination", 4), exam("Final written examination", 4)];
    const result = reconcileCourseSpecSlt(weeks, [clo(null)], [assessment(null, null)], { declaredHours: 120 });
    expect(result.instructionalWeeks).toBe(14);
    expect(result.weeklyTotal).toBe(120);
    expect(result.assessmentOnlyTotal).toBe(8);
    expect(result.blocking).toEqual([]);
    expect(result.warnings).toContain("missing-clo-allocation");
    expect(result.warnings).toContain("missing-assessment-allocation");
    expect(courseSpecSessionType(weeks[0]!)).toBe("teaching");
    expect(courseSpecHasWeekAssessment(weeks[0]!)).toBe(false);
    expect(courseSpecWeeklyPlanWeekAttention({...weeks[14]!, assessment: "0"})).toContain("Assessment");
    expect(courseSpecSessionType({...weeks[14]!, sessionType: "teaching"})).toBe("teaching");
    expect(courseSpecSessionType({...teaching(8), topic: "Midterm Examination and Reflective Learning", assessment: "Reflective task"})).toBe("teaching_and_assessment");
  });
  test("DSS301: assessment sessions stay in the weekly ledger; policy can require missing allocations", () => {
    const weeks = [...Array.from({length: 14}, () => teaching(8)), exam("Midterm Assessment", 3), exam("Final Assessment", 5)];
    const result = reconcileCourseSpecSlt(weeks, [clo(120)], [assessment(null, null)], { declaredHours: 120, requireAssessmentAllocation: true });
    expect(result.weeklyTotal).toBe(120);
    expect(result.instructionalTotal).toBe(112);
    expect(result.blocking).toContain("missing-assessment-allocation");
    expect(result.blocking).not.toContain("total-mismatch");
  });
  test("WEF201: mixed week and fifteenth instructional row retained; 52 assessment hours not added to 120", () => {
    const weeks = [...Array.from({length: 14}, () => teaching(8)), {...teaching(4), topic: "Midterm Examination and Reflective Learning", sessionType: "teaching_and_assessment" as const, assessment: "Exam"}, exam("Final Assessment", 4)];
    const result = reconcileCourseSpecSlt(weeks, [clo(120)], [assessment(8, 44)], { declaredHours: 120, accountingMode: "inclusive" });
    expect(courseSpecInstructionalWeeks(weeks)).toHaveLength(15);
    expect(result.weeklyTotal).toBe(120);
    expect(result.assessmentTotal).toBe(52);
    expect(result.separateTotal).toBe(168);
    expect(result.inclusiveMatches).toBe(true);
    expect(result.separateMatches).toBe(false);
    expect(result.blocking).toEqual([]);
    expect(result.warnings).toContain("verify-assessment-overlap");
    const stricter = reconcileCourseSpecSlt(weeks, [clo(120)], [assessment(8, 44)], { declaredHours: 120, maxInstructionalWeeks: 14 });
    expect(stricter.blocking).toContain("instructional-weeks-above-policy");
    expect(stricter.instructionalWeeks).toBe(15);
  });
  test("separate convention only counts instructional and documented assessment allocations once", () => {
    const result = reconcileCourseSpecSlt([teaching(90), exam("Final Exam", 2)], [clo(120)], [assessment(2, 28)], { declaredHours: 120, accountingMode: "separate" });
    expect(result.separateMatches).toBe(true);
    expect(result.inclusiveMatches).toBe(false);
    expect(result.blocking).toEqual([]);
  });
  test("mismatch, invalid hours, excessive assessment and CLO total rejected; inactive rows ignored", () => {
    const result = reconcileCourseSpecSlt([{...teaching(100), otherHours: -1}], [clo(119), {...clo(100), status: "inactive"}], [assessment(121, 0), {...assessment(900, 900), status: "inactive"}], { declaredHours: 120 });
    expect(result.blocking).toContain("invalid-hours");
    expect(result.blocking).toContain("total-mismatch");
    expect(result.blocking).toContain("clo-total-mismatch");
    expect(result.blocking).toContain("assessment-exceeds-declared");
    expect(result.assessmentTotal).toBe(121);
  });
});


test("matching arithmetic cannot hide assessment components outside the weekly ledger", () => {
  const result = reconcileCourseSpecSlt([teaching(120)], [clo(120)], [assessment(8, 44)], { declaredHours: 120, accountingMode: "inclusive" });
  expect(result.inclusiveMatches).toBe(false);
  expect(result.blocking).toContain("total-mismatch");
  expect(result.warnings).toContain("assessment-components-exceed-weekly-ledger");
});

test("separate ledger cannot discard scheduled assessment-only hours", () => {
  const result = reconcileCourseSpecSlt([teaching(90), exam("Final Exam", 40)], [clo(120)], [assessment(2, 28)], { declaredHours: 120, accountingMode: "separate" });
  expect(result.separateMatches).toBe(false);
  expect(result.blocking).toContain("weekly-exceeds-declared");
  expect(result.blocking).toContain("total-mismatch");
});

describe("TSA-R4 candidate inclusive subledger (synthetic identities)", () => {
  const ledger = [
    [2,1,1,0,3], [2,1,1,0,3], [2,1,1,0,3], [2,1,1,0,3],
    [2,1,1,0,4], [2,1,1,0,4], [2,1,1,0,4], [2,0,0,1,3],
    [2,1,1,0,4], [2,1,1,0,4], [2,1,1,0,4], [2,1,1,0,4],
    [2,1,1,0,4], [2,1,1,0,5], [0,2,2,0,3], [2,0,0,1,3],
  ] as const;
  const weeks: CourseSpecReadinessWeek[] = ledger.map(([l,t,p,o,i], n) => ({
    ...teaching(7), id: "week-" + (n+1), lectureHours:l, tutorialHours:t,
    practiceHours:p, otherHours:o, selfStudyHours:i,
    sessionType: [2,4,5,6,7,8,10,12,14,15,16].includes(n+1) ? "teaching_and_assessment" : "teaching",
    assessment: "Synthetic evidence",
  }));
  const clos = [34,40,32,14].map((h,n) => ({...clo(h), code:"CLO"+(n+1)}));
  const items = [["A1.1",1,3],["A1.2",1,3],["A1.3",1,4],["A1.4",1,4],
    ["A2",1,4],["A3.1",1,3],["A3.2",1,3],["A3.3",1,3],["A4.1",2,12],
    ["A4.2",2,2],["A5",1,4]] as const;
  const assessments = items.map(([id,s,i]) => ({...assessment(s,i),id}));
  const allocations = [
    [2,"A1.1",.5,2], [4,"A1.2",1,3], [5,"A1.3",1,4], [6,"A1.4",1,4],
    [7,"A1.1",.5,1], [7,"A2",0,1], [8,"A2",1,3],
    [9,"A3.1",0,2], [9,"A4.1",0,2], [10,"A3.1",1,1], [10,"A4.1",0,2],
    [11,"A3.2",0,2], [11,"A4.1",0,1], [12,"A3.2",1,1], [12,"A4.1",0,2],
    [13,"A3.3",0,2], [13,"A4.1",0,2], [14,"A3.3",1,1], [14,"A4.1",0,2.5],
    [14,"A4.2",0,1.5], [15,"A4.1",2,.5], [15,"A4.2",2,.5], [15,"A5",0,1], [16,"A5",1,3],
  ] as const;
  const rows: {weekId:string;assessmentId:string;supervisedHours:number;independentHours:number}[] = allocations.map(([w,assessmentId,supervisedHours,independentHours]) =>
    ({weekId:"week-"+w,assessmentId,supervisedHours,independentHours}));
  const run = (inclusiveAllocations = rows) => reconcileCourseSpecSlt(weeks,clos,assessments,{
    declaredHours:120,accountingMode:"inclusive",requireCloAllocation:true,requireAssessmentAllocation:true,inclusiveAllocations,
  });
  test("accepted candidate reconciles all 24 pairs and 16 sessions without double-counting", () => {
    const r = run();
    expect(rows).toHaveLength(24);
    expect(r.weeklyTotal).toBe(120);
    expect(r.cloTotal).toBe(120);
    expect(r.assessmentTotal).toBe(58);
    expect(r.separateTotal).toBe(178);
    expect(r.instructionalWeeks).toBe(16);
    expect(r.blocking).toEqual([]);
    expect(r.warnings).toContain("verify-assessment-overlap");
  });
  test("matching aggregate totals cannot hide an overloaded week", () => {
    const moved = rows.map(x => x.assessmentId === "A4.2" && x.weekId === "week-14" ? {...x,weekId:"week-13"} : x);
    expect(run(moved).blocking).toContain("inclusive-allocation-exceeds-week");
  });
  test("duplicates, missing allocations and unknown identities reject", () => {
    expect(run([...rows,rows[0]!]).blocking).toContain("duplicate-inclusive-allocation");
    expect(run(rows.slice(1)).blocking).toContain("inclusive-allocation-assessment-mismatch");
    expect(run(rows.map((x,i)=>i===0?{...x,assessmentId:"inactive-or-unknown"}:x)).blocking).toContain("orphan-inclusive-allocation");
  });
  test("negative time and unspecified candidate mode reject", () => {
    expect(run(rows.map((x,i)=>i===0?{...x,independentHours:-1}:x)).blocking).toContain("invalid-inclusive-allocation-hours");
    expect(reconcileCourseSpecSlt(weeks,clos,assessments,{declaredHours:120,inclusiveAllocations:rows}).blocking).toContain("inclusive-allocation-mode-unconfirmed");
  });
});
