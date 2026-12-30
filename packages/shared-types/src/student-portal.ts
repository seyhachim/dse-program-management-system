import { z } from "zod";
import type { StudentAcademicCalendarView } from "./academic-calendar.ts";
import type { MeetingActivityType, MeetingDay } from "./offerings.ts";

export interface PortalLecturer {
  id: string;
  name: string;
  email: string;
  title: string | null;
}

export interface PortalMeeting {
  id: string;
  dayOfWeek: MeetingDay;
  startTime: string;
  endTime: string;
  building: string | null;
  room: string | null;
  activityType: MeetingActivityType;
}

export interface PortalCriterionEvidence {
  assessmentItemId: string;
  rubricId: string;
  criterionId: string;
  criterionName: string;
  score: number;
  maxScore: number;
  rawPercentage: number;
  rubricLevelLabel: string | null;
  rubricContentHash: string;
  cloCodes: string[];
}

export interface PortalRubricCriterion {
  id: string;
  name: string;
  cloCodes: string[];
  scoringScope?: "group" | "individual";
  levels: Array<{ id: string; label: string; points: number }>;
}

export interface PortalAssessmentResult {
  assessmentItemId: string;
  score: number;
  maxScore: number;
  percentage: number;
  weightedCourseContribution: number | null;
  feedback: string;
  publishedAt: string;
  criterionEvidence: PortalCriterionEvidence[];
}

export type CloAchievementStatus =
  | "achieved"
  | "developing"
  | "needs-attention"
  | "not-enough-evidence";

export interface PortalCloAchievement {
  code: string;
  description: string;
  percentage: number | null;
  status: CloAchievementStatus;
  evidenceCount: number;
  evidence: Array<{
    assessmentItemId: string;
    assessmentName: string;
    rawPercentage: number;
    source: "assessment" | "criterion";
    rubricId?: string;
    criterionId?: string;
    criterionName?: string;
    score?: number;
    maxScore?: number;
    rubricContentHash?: string;
  }>;
}

export type PortalCourseLifecycle = "planned" | "current" | "historical";

export interface PortalCourseSummary {
  offeringId: string;
  enrollmentId: string;
  courseId: string;
  code: string;
  title: string;
  description: string | null;
  credits: number | null;
  term: string;
  sectionCode: string;
  teachingStartDate: string | null;
  teachingEndDate: string | null;
  lifecycle: PortalCourseLifecycle;
  lecturer: PortalLecturer | null;
  coLecturers: PortalLecturer[];
  meetings: PortalMeeting[];
  specAvailable: boolean;
  nextAssessment: {
    id: string;
    name: string;
    dueAt: string | null;
    dueWeek: number | null;
  } | null;
}

export interface OfferingResultAccessPolicy {
  offeringId: string;
  requireSurveyBeforeResults: boolean;
}

export interface ProvisionalResultAccess {
  requireSurveyBeforeResults: boolean;
  surveyCompleted: boolean;
  canViewProvisionalResults: boolean;
  hiddenProvisionalAssessmentCount: number;
}

export interface PortalCourseDetail extends PortalCourseSummary {
  clos: Array<{
    code: string;
    description: string;
    level: string | null;
    mappedPlos: string[];
  }>;
  weeks: Array<{
    id: string;
    week: number;
    topic: string;
    cloCodes: string[];
    learningOutcomes: string[];
    activities: string[];
  }>;
  assessments: Array<{
    id: string;
    name: string;
    type: string;
    description: string;
    mode: "individual" | "group" | "group_individual";
    cloCodes: string[];
    weight: number | null;
    countsTowardGrade: boolean;
    courseGradeWeight: number | null;
    dueAt: string | null;
    dueWeek: number | null;
    format: string;
    submissionMethod: string;
    instructions: string;
    rubricName: string;
    rubricCriteria?: PortalRubricCriterion[];
    result: PortalAssessmentResult | null;
  }>;
  resources: Array<{
    id: string;
    resourceType: string;
    title: string;
    url: string;
    notes: string;
    // Optional fields keep the legacy course detail response compatible.
    section?: string;
    kind?: string;
    authors?: string;
    publisher?: string;
    year?: string;
    isbn?: string;
  }>;
  totalCourseGrade: number | null;
  courseGradeComplete: boolean;
  completedGradeWeight: number;
  configuredGradeWeight: number;
  achievements: PortalCloAchievement[];
  overallAchievement: number | null;
  feedbackSubmitted: boolean;
  provisionalResultAccess?: ProvisionalResultAccess;
}

export interface PortalAnnouncement {
  id: string;
  offeringId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  title: string;
  body: string;
  pinned: boolean;
  authorName: string;
  publishedAt: string;
}

export interface StudentPortalHome {
  student: { id: string; name: string; studentId: string | null; email: string };
  courses: PortalCourseSummary[];
  upcomingAssessments: Array<{
    offeringId: string;
    courseCode: string;
    assessmentId: string;
    name: string;
    dueAt: string | null;
    dueWeek: number | null;
    weight: number | null;
  }>;
  announcements: PortalAnnouncement[];
  academicCalendar: StudentAcademicCalendarView;
  overallAchievement: number | null;
}

export const STUDENT_PORTAL_TIME_ZONE = "Asia/Phnom_Penh" as const;

export interface PortalAssessmentOverview {
  offeringId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  term: string;
  assessmentId: string;
  name: string;
  type: string;
  description: string;
  mode: "individual" | "group" | "group_individual";
  cloCodes: string[];
  weight: number | null;
  dueAt: string | null;
  dueWeek: number | null;
  format: string;
  submissionMethod: string;
  instructions: string;
  rubricName: string;
  rubricCriteria: PortalRubricCriterion[];
}

export interface PortalCourseDocumentDownload {
  fileName: string;
  contentType: "text/html; charset=utf-8";
  content: string;
}
export type PortalAssessmentDeadlineState = "overdue" | "upcoming" | "week-only" | "unscheduled";

export function portalAssessmentDeadlineState(
  assessment: Pick<PortalAssessmentOverview, "dueAt" | "dueWeek">,
  now = new Date(),
): PortalAssessmentDeadlineState {
  if (assessment.dueAt) {
    return new Date(assessment.dueAt).getTime() < now.getTime() ? "overdue" : "upcoming";
  }
  return assessment.dueWeek !== null ? "week-only" : "unscheduled";
}

export function comparePortalAssessmentDeadlines(
  left: Pick<PortalAssessmentOverview, "dueAt" | "dueWeek" | "courseCode" | "name">,
  right: Pick<PortalAssessmentOverview, "dueAt" | "dueWeek" | "courseCode" | "name">,
): number {
  if (left.dueAt && right.dueAt) {
    const exact = left.dueAt.localeCompare(right.dueAt);
    if (exact !== 0) return exact;
  } else if (left.dueAt) {
    return -1;
  } else if (right.dueAt) {
    return 1;
  } else if (left.dueWeek !== null && right.dueWeek !== null) {
    const week = left.dueWeek - right.dueWeek;
    if (week !== 0) return week;
  } else if (left.dueWeek !== null) {
    return -1;
  } else if (right.dueWeek !== null) {
    return 1;
  }

  const course = left.courseCode.localeCompare(right.courseCode);
  return course !== 0 ? course : left.name.localeCompare(right.name);
}

export const CourseFeedbackInput = z.object({
  overallRating: z.coerce.number().int().min(1).max(5),
  teachingClarityRating: z.coerce.number().int().min(1).max(5),
  assessmentClarityRating: z.coerce.number().int().min(1).max(5),
  workload: z.enum(["light", "appropriate", "heavy"]),
  positiveComment: z.string().trim().max(2000).default(""),
  improvementComment: z.string().trim().max(2000).default(""),
});
export type CourseFeedbackInput = z.infer<typeof CourseFeedbackInput>;

export const PublishAnnouncementInput = z.object({
  offeringId: z.string().uuid(),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(10000),
  pinned: z.boolean().default(false),
});
export type PublishAnnouncementInput = z.infer<typeof PublishAnnouncementInput>;

export const SetOfferingResultAccessPolicyInput = z.object({
  requireSurveyBeforeResults: z.boolean(),
});
export type SetOfferingResultAccessPolicyInput = z.infer<typeof SetOfferingResultAccessPolicyInput>;

/** Save one lecturer-entered assessment result without making it student-visible. */
export const SaveAssessmentResultInput = z.object({
  enrollmentId: z.string().uuid(),
  assessmentItemId: z.string().min(1),
  score: z.coerce.number().min(0),
  maxScore: z.coerce.number().positive(),
  feedback: z.string().trim().max(5000).default(""),
}).refine((value) => value.score <= value.maxScore, {
  message: "Score cannot exceed maximum score",
  path: ["score"],
});
export type SaveAssessmentResultInput = z.infer<typeof SaveAssessmentResultInput>;

export const ImportAssessmentDraftsInput = z.object({
  offeringId: z.string().uuid(), assessmentItemId: z.string().min(1).max(160),
  maxScore: z.number().finite().positive(),
  rows: z.array(z.object({ enrollmentId: z.string().uuid(), score: z.number().finite().nonnegative() }).strict()).min(1).max(250),
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.rows.forEach((row, i) => {
    if (seen.has(row.enrollmentId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rows", i, "enrollmentId"], message: "Duplicate enrollment" });
    seen.add(row.enrollmentId);
    if (row.score > value.maxScore) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rows", i, "score"], message: "Score exceeds maximum" });
  });
});
export type ImportAssessmentDraftsInput = z.infer<typeof ImportAssessmentDraftsInput>;

/** Replace the private criterion-score set for one draft whole-assessment result. */
export const SaveAssessmentCriterionScoresInput = z.object({
  enrollmentId: z.string().uuid(),
  assessmentItemId: z.string().min(1),
  scores: z.array(z.object({
    criterionId: z.string().min(1),
    score: z.number().finite().min(0),
    rubricLevelId: z.string().nullable().optional(),
  })),
  feedback: z.string().trim().max(5000).optional(),
});
export type SaveAssessmentCriterionScoresInput = z.infer<typeof SaveAssessmentCriterionScoresInput>;

/** Explicitly publish every complete draft row for one assessment in one offering. */
export const PublishAssessmentResultsInput = z.object({
  offeringId: z.string().uuid(),
  assessmentItemId: z.string().min(1),
});
export type PublishAssessmentResultsInput = z.infer<typeof PublishAssessmentResultsInput>;

/** Finalize one fully-published assessment result set as the official locked state. */
export const FinalizeAssessmentResultsInput = z.object({
  offeringId: z.string().uuid(),
  assessmentItemId: z.string().min(1),
});
export type FinalizeAssessmentResultsInput = z.infer<typeof FinalizeAssessmentResultsInput>;

/** Apply one controlled correction to an already-finalized result. */
export const CorrectFinalizedAssessmentResultInput = z.object({
  assessmentResultId: z.string().uuid(),
  score: z.coerce.number().min(0),
  maxScore: z.coerce.number().positive(),
  feedback: z.string().trim().max(5000).default(""),
  reason: z.string().trim().min(1, "A correction reason is required").max(2000),
  expectedUpdatedAt: z.string().datetime(),
  questionScores: z.array(z.object({ criterionId: z.string().min(1), score: z.number().finite().nonnegative() })).min(1).optional(),
}).refine((value) => value.score <= value.maxScore, {
  message: "Score cannot exceed maximum score",
  path: ["score"],
});
export type CorrectFinalizedAssessmentResultInput = z.infer<typeof CorrectFinalizedAssessmentResultInput>;

export interface PublishAssessmentResultsResponse {
  offeringId: string;
  assessmentItemId: string;
  publishedCount: number;
  previouslyPublishedCount: number;
  publishedAt: string;
  publishedById: string;
}

export interface FinalizeAssessmentResultsResponse {
  offeringId: string;
  assessmentItemId: string;
  finalizedCount: number;
  finalizedAt: string;
  finalizedById: string;
}

export interface CorrectFinalizedAssessmentResultResponse {
  assessmentResultId: string;
  correctionId: string;
  score: number;
  maxScore: number;
  feedback: string;
  correctedAt: string;
  correctedById: string;
  updatedAt: string;
}

/** @deprecated Use SaveAssessmentResultInput. Kept temporarily for source compatibility. */
export const PublishAssessmentResultInput = SaveAssessmentResultInput;
export type PublishAssessmentResultInput = SaveAssessmentResultInput;

export const SetAssessmentDeadlineInput = z.object({
  offeringId: z.string().uuid(),
  assessmentItemId: z.string().min(1),
  dueAt: z.string().datetime(),
});
export type SetAssessmentDeadlineInput = z.infer<typeof SetAssessmentDeadlineInput>;

export interface CourseDeliveryRubricCriterion {
  maxPoints?: number;
  id: string;
  name: string;
  cloCodes: string[];
  scoringScope: "group" | "individual";
  levels: Array<{ id: string; label: string; points: number }>;
}

export interface CourseDeliveryCriterionScore {
  criterionId: string;
  score: number;
  maxScore: number;
  rubricLevelId: string | null;
  rubricLevelLabel: string | null;
}

export interface CourseDeliveryResultRow {
  enrollmentId: string;
  studentId: string;
  studentCode: string | null;
  studentName: string;
  score: number | null;
  maxScore: number | null;
  feedback: string;
  publishedAt: string | null;
  finalizedAt: string | null;
  criterionScores: CourseDeliveryCriterionScore[];
}

export interface CourseDeliveryAssessment {
  instrumentKind?: "rubric" | "marking_scheme";
  id: string;
  name: string;
  type: string;
  mode: "individual" | "group" | "group_individual";
  groupWeight: number | null;
  individualWeight: number | null;
  weight: number | null;
  countsTowardGrade: boolean;
  courseGradeWeight: number | null;
  cloCodes: string[];
  dueWeek: number | null;
  dueAt: string | null;
  rubricId: string | null;
  rubricName: string;
  rubricContentHash: string | null;
  rubricCriteria: CourseDeliveryRubricCriterion[];
  results: CourseDeliveryResultRow[];
}

export interface CourseDeliveryAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  authorName: string;
  publishedAt: string | null;
}

export interface CourseFeedbackSummary {
  responseCount: number;
  minimumResponses: number;
  available: boolean;
  averages: {
    overall: number;
    teachingClarity: number;
    assessmentClarity: number;
  } | null;
  workload: {
    light: number;
    appropriate: number;
    heavy: number;
  };
  positiveComments: string[];
  improvementComments: string[];
}

export interface CourseDeliveryOffering {
  offeringId: string;
  courseId: string;
  code: string;
  title: string;
  term: string;
  sectionCode: string;
  status: string;
  specificationStatus: string | null;
  studentCount: number;
  assessments: CourseDeliveryAssessment[];
  announcements: CourseDeliveryAnnouncement[];
  feedback: CourseFeedbackSummary;
}


export const SaveAssessmentGroupsInput = z.object({
  groups: z.array(z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(120),
    enrollmentIds: z.array(z.string().uuid()),
  })).min(1),
}).superRefine((value, ctx) => {
  const names = new Set<string>();
  const members = new Set<string>();
  value.groups.forEach((group, groupIndex) => {
    const name = group.name.toLocaleLowerCase();
    if (names.has(name)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["groups", groupIndex, "name"], message: "Group names must be unique" });
    names.add(name);
    group.enrollmentIds.forEach((id, memberIndex) => {
      if (members.has(id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["groups", groupIndex, "enrollmentIds", memberIndex], message: "A student can belong to only one group" });
      members.add(id);
    });
  });
});
export type SaveAssessmentGroupsInput = z.infer<typeof SaveAssessmentGroupsInput>;

export const SaveAssessmentGroupScoreInput = z.object({
  score: z.coerce.number().min(0),
  maxScore: z.coerce.number().positive(),
  feedback: z.string().trim().max(5000).default(""),
}).refine((value) => value.score <= value.maxScore, { message: "Score cannot exceed maximum score", path: ["score"] });
export type SaveAssessmentGroupScoreInput = z.infer<typeof SaveAssessmentGroupScoreInput>;

export const SaveAssessmentSourceCriterionScoresInput = z.object({
  scores: z.array(z.object({
    criterionId: z.string().min(1),
    score: z.coerce.number().min(0),
    rubricLevelId: z.string().nullable().optional(),
  })),
});
export type SaveAssessmentSourceCriterionScoresInput = z.infer<typeof SaveAssessmentSourceCriterionScoresInput>;

export const SaveAssessmentIndividualComponentInput = z.object({
  score: z.coerce.number().min(0),
  maxScore: z.coerce.number().positive(),
  feedback: z.string().trim().max(5000).default(""),
  adjustmentPoints: z.coerce.number().default(0),
  adjustmentReason: z.string().trim().max(2000).default(""),
}).superRefine((value, ctx) => {
  const adjusted = value.score + value.adjustmentPoints;
  if (adjusted < 0 || adjusted > value.maxScore) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adjustmentPoints"], message: "Adjusted score must remain between 0 and the maximum score" });
  if (value.adjustmentPoints !== 0 && !value.adjustmentReason) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adjustmentReason"], message: "An adjustment reason is required" });
});
export type SaveAssessmentIndividualComponentInput = z.infer<typeof SaveAssessmentIndividualComponentInput>;

export const CorrectAssessmentGroupScoreInput = z.object({
  score: z.coerce.number().min(0),
  maxScore: z.coerce.number().positive(),
  feedback: z.string().trim().max(5000).default(""),
  reason: z.string().trim().min(1).max(2000),
  expectedUpdatedAt: z.string().datetime(),
}).refine((value) => value.score <= value.maxScore, {
  message: "Score cannot exceed maximum score",
  path: ["score"],
});
export type CorrectAssessmentGroupScoreInput = z.infer<typeof CorrectAssessmentGroupScoreInput>;

export const CorrectAssessmentIndividualComponentInput = z.object({
  score: z.coerce.number().min(0),
  maxScore: z.coerce.number().positive(),
  feedback: z.string().trim().max(5000).default(""),
  adjustmentPoints: z.coerce.number().default(0),
  adjustmentReason: z.string().trim().max(2000).default(""),
  reason: z.string().trim().min(1).max(2000),
  expectedUpdatedAt: z.string().datetime(),
}).superRefine((value, ctx) => {
  const adjusted = value.score + value.adjustmentPoints;
  if (adjusted < 0 || adjusted > value.maxScore) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["adjustmentPoints"],
      message: "Adjusted score must remain between 0 and the maximum score",
    });
  }
  if (value.adjustmentPoints !== 0 && !value.adjustmentReason) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["adjustmentReason"],
      message: "An adjustment reason is required",
    });
  }
});
export type CorrectAssessmentIndividualComponentInput = z.infer<typeof CorrectAssessmentIndividualComponentInput>;

export interface GroupAssessmentWorkspace {
  offeringId: string;
  courseSpecId: string;
  assessmentItemId: string;
  assessmentName: string;
  mode: "group" | "group_individual";
  groupWeight: number | null;
  individualWeight: number | null;
  enrollments: Array<{ enrollmentId: string; studentId: string; studentCode: string | null; studentName: string }>;
  rubricId: string | null;
  rubricName: string;
  rubricContentHash: string | null;
  rubricCriteria: CourseDeliveryRubricCriterion[];
  groups: Array<{
    id: string;
    name: string;
    sortOrder: number;
    membershipLockedAt: string | null;
    publishedAt: string | null;
    finalizedAt: string | null;
    members: Array<{ enrollmentId: string; studentId: string; studentCode: string; studentName: string }>;
    score: null | {
      id: string;
      score: number;
      maxScore: number;
      feedback: string;
      updatedAt: string;
      criterionScores: CourseDeliveryCriterionScore[];
    };
    individualComponents: Array<{
      id: string;
      enrollmentId: string;
      score: number;
      maxScore: number;
      feedback: string;
      adjustmentPoints: number;
      adjustmentReason: string;
      updatedAt: string;
      criterionScores: CourseDeliveryCriterionScore[];
    }>;
  }>;
  readiness: {
    readyToPublish: boolean;
    unassignedEnrollmentIds: string[];
    emptyGroupIds: string[];
    missingGroupScoreIds: string[];
    missingGroupCriterionGroupIds: string[];
    missingIndividualEnrollmentIds: string[];
    missingIndividualCriterionEnrollmentIds: string[];
    invalidWeightConfiguration: boolean;
  };
  audit: Array<{ id: string; action: string; groupId: string | null; enrollmentId: string | null; actorName: string; reason: string; createdAt: string }>;
}

/** Lecturer-only calculation preview. Draft marks are included and must never be sent to student endpoints. */
export interface CourseDeliveryStudentResultReview {
  enrollmentId: string;
  studentId: string;
  studentCode: string | null;
  studentName: string;
  totalCourseGrade: number | null;
  courseGradeComplete: boolean;
  completedGradeWeight: number;
  configuredGradeWeight: number;
  achievements: PortalCloAchievement[];
  overallAchievement: number | null;
}

export interface CourseDeliveryResultReview {
  offeringId: string;
  courseSpecId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  rows: CourseDeliveryStudentResultReview[];
}
