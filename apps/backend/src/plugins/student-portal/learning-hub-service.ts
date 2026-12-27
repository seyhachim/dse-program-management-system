import { Prisma, type LearningHubLesson, type LearningHubReadiness, type LearningHubSubmission, type LearningHubFeedback } from "@prisma/client";
import {
  LearningHubLessonContentSchema,
  type LearningHubLessonContent, type LearningHubStudentContent, type LearningHubVersion,
  type LearningHubReadinessReceipt, type LearningHubPracticeReceipt, type LearningHubStudentWeek,
  type LearningHubStaffIndex, type LearningHubStaffRoster, type LearningHubStaffSubmission,
  type PublishLearningHubLessonInput, type SubmitLearningHubReadinessInput,
  type SubmitLearningHubPracticeInput, type SubmitLearningHubFeedbackInput,
} from "@dse-pms/shared-types";
import { hasAnyRoleInProgramme, type AuthUser } from "../../core/auth/token.ts";
import { prisma } from "../../core/db/prisma.ts";
import { PortalAccessError, PortalConflictError, PortalNotFoundError, studentPortalService } from "./service.ts";

type Tx = Prisma.TransactionClient;
type StudentIdentity = { enrollmentId: string; studentId: string };

export function pilotEnabled(offeringId: string, configured = process.env.LEARNING_HUB_PILOT_OFFERING_ID): boolean {
  return Boolean(configured && configured === offeringId);
}
export function studentContent(content: LearningHubLessonContent): LearningHubStudentContent {
  const { questions, ...rest } = content;
  return { ...rest, questions: questions.map(({ prompt, options, concept }) => ({ prompt, options, concept })) };
}
export function scoreReadiness(content: LearningHubLessonContent, answers: number[]) {
  if (answers.length !== 5 || content.questions.some((q, i) => !Number.isInteger(answers[i]) || answers[i]! < 0 || answers[i]! >= q.options.length)) {
    throw new PortalConflictError("Complete all five questions");
  }
  return content.questions.reduce((sum, q, i) => sum + Number(q.correct === answers[i]), 0);
}

function assertPilot(offeringId: string) {
  if (!pilotEnabled(offeringId)) throw new PortalNotFoundError("Learning Hub pilot is not enabled for this offering");
}

async function scope(tx: Tx, offeringId: string, lock: boolean) {
  assertPilot(offeringId);
  // All lesson publishing and student writes serialize on the offering row.
  // Keep the spec binding stable while checking latest-version and enrollment scope.
  if (lock) await tx.$queryRaw`SELECT id FROM "Offering" WHERE id = ${offeringId} FOR UPDATE`;
  const offering = await tx.offering.findUnique({
    where: { id: offeringId },
    select: {
      id: true, status: true, courseId: true, lecturerId: true,
      course: { select: { code: true, programmeId: true } },
      coLecturers: { select: { lecturerId: true } },
      courseSpec: { select: { id: true, courseId: true, reviewStatus: true,
        weeks: { select: { id: true, week: true, topic: true }, orderBy: [{ week: "asc" }, { order: "asc" }] },
      } },
    },
  });
  if (!offering || offering.status !== "Active" || offering.course.code !== "WEF201" ||
      !offering.courseSpec || offering.courseSpec.reviewStatus !== "Approved" ||
      offering.courseSpec.courseId !== offering.courseId) throw new PortalNotFoundError("An active WEF201 offering with an approved specification is required");
  return { ...offering, courseSpec: offering.courseSpec };
}

type Scope = Awaited<ReturnType<typeof scope>>;
export function canManageLearningHub(user: AuthUser, offering: Pick<Scope, "lecturerId" | "coLecturers" | "course">): boolean {
  return user.roles.includes("lecturer") && (user.id === offering.lecturerId || offering.coLecturers.some((item) => item.lecturerId === user.id)) ||
    hasAnyRoleInProgramme(user, ["admin", "program_coordinator"], offering.course.programmeId);
}
function authorizeStaff(user: AuthUser, offering: Scope) {
  if (!canManageLearningHub(user, offering)) throw new PortalAccessError("Only the assigned teaching team or authorized programme managers can manage this Learning Hub");
}
async function identity(tx: Tx, userId: string, offeringId: string, enrollmentId: string): Promise<StudentIdentity> {
  await tx.$queryRaw`SELECT e.id FROM "Enrollment" e JOIN "Student" s ON s.id=e."studentId" WHERE e.id=${enrollmentId} AND e."offeringId"=${offeringId} AND s."userId"=${userId} FOR SHARE OF e, s`;
  const record = await tx.enrollment.findFirst({
    where: { id: enrollmentId, offeringId, student: { userId, status: "Active", email: { not: null } } },
    select: { id: true, studentId: true },
  });
  if (!record) throw new PortalNotFoundError("Enrolled course not found");
  return { enrollmentId: record.id, studentId: record.studentId };
}
async function studentContext(userId: string, offeringId: string) {
  assertPilot(offeringId);
  const detail = await studentPortalService.course(userId, offeringId);
  if (detail.code !== "WEF201" || detail.lifecycle !== "current" || !detail.specAvailable) throw new PortalNotFoundError("Learning Hub unavailable");
  return detail;
}

function contentOf(row: LearningHubLesson) {
  return LearningHubLessonContentSchema.parse(row.content);
}
function versionOf(row: LearningHubLesson): LearningHubVersion {
  return { id: row.id, weekId: row.weekId, version: row.version, title: contentOf(row).title, publishedAt: row.publishedAt.toISOString() };
}
function readinessReceipt(row: LearningHubReadiness, content: LearningHubLessonContent): LearningHubReadinessReceipt {
  return { score: row.score, total: 5, note: row.note, submittedAt: row.submittedAt.toISOString(),
    results: content.questions.map((q, i) => ({ correct: row.answers[i] === q.correct, explanation: q.explanation })),
  };
}
function submissionReceipt(row: LearningHubSubmission & { feedback: LearningHubFeedback | null }): LearningHubPracticeReceipt {
  return { id: row.id, submittedAt: row.submittedAt.toISOString(), feedback: row.feedback?.text ?? null };
}
async function latest(tx: Tx, offering: Scope, weekId: string) {
  return tx.learningHubLesson.findFirst({ where: { offeringId: offering.id, courseSpecId: offering.courseSpec.id, weekId }, orderBy: { version: "desc" } });
}
async function scopedLesson(tx: Tx, offering: Scope, lessonId: string, currentOnly: boolean) {
  const lesson = await tx.learningHubLesson.findFirst({ where: { id: lessonId, offeringId: offering.id, courseSpecId: offering.courseSpec.id } });
  if (!lesson) throw new PortalNotFoundError("Lesson not found");
  if (currentOnly && (await latest(tx, offering, lesson.weekId))?.id !== lesson.id) throw new PortalConflictError("This lesson version has been replaced. Reload the current lesson.");
  return lesson;
}
function assertWeek(offering: Scope, weekId: string) {
  if (!offering.courseSpec.weeks.some((w) => w.id === weekId)) throw new PortalNotFoundError("Approved teaching week not found");
}
function assertSameEnrollment(row: { enrollmentId: string }, student: StudentIdentity) {
  if (row.enrollmentId !== student.enrollmentId) throw new PortalConflictError("The previous record belongs to an earlier enrollment; ask your lecturer to review it.");
}
export const learningHubService = {
  async studentWeek(userId: string, offeringId: string, weekId: string): Promise<LearningHubStudentWeek> {
    const detail = await studentContext(userId, offeringId);
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, false);
      const student = await identity(tx, userId, offeringId, detail.enrollmentId);
      assertWeek(offering, weekId);
      const row = await latest(tx, offering, weekId);
      if (!row) return { lesson: null, readiness: null, submission: null };
      const content = contentOf(row);
      const [readiness, submission] = await Promise.all([
        tx.learningHubReadiness.findFirst({ where: { lessonId: row.id, ...student } }),
        tx.learningHubSubmission.findFirst({ where: { lessonId: row.id, ...student }, include: { feedback: true } }),
      ]);
      return { lesson: { ...versionOf(row), content: studentContent(content) },
        readiness: readiness ? readinessReceipt(readiness, content) : null,
        submission: submission ? submissionReceipt(submission) : null };
    });
  },

  async readiness(userId: string, offeringId: string, lessonId: string, input: SubmitLearningHubReadinessInput): Promise<LearningHubReadinessReceipt> {
    const detail = await studentContext(userId, offeringId);
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, true);
      const student = await identity(tx, userId, offeringId, detail.enrollmentId);
      const lesson = await scopedLesson(tx, offering, lessonId, true);
      const content = contentOf(lesson);
      const existing = await tx.learningHubReadiness.findUnique({ where: { lessonId_studentId: { lessonId, studentId: student.studentId } } });
      if (existing) {
        assertSameEnrollment(existing, student);
        if (JSON.stringify(existing.answers) !== JSON.stringify(input.answers) || existing.note !== input.note) throw new PortalConflictError("Readiness was already submitted for this version");
        return readinessReceipt(existing, content);
      }
      const score = scoreReadiness(content, input.answers);
      const row = await tx.learningHubReadiness.create({ data: { lessonId, ...student, answers: input.answers, note: input.note, score } });
      return readinessReceipt(row, content);
    });
  },

  async submit(userId: string, offeringId: string, lessonId: string, input: SubmitLearningHubPracticeInput): Promise<LearningHubPracticeReceipt> {
    const detail = await studentContext(userId, offeringId);
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, true);
      const student = await identity(tx, userId, offeringId, detail.enrollmentId);
      await scopedLesson(tx, offering, lessonId, true);
      const readiness = await tx.learningHubReadiness.findFirst({ where: { lessonId, ...student } });
      if (!readiness) throw new PortalConflictError("Complete the readiness check for this lesson version first");
      const existing = await tx.learningHubSubmission.findUnique({ where: { lessonId_studentId: { lessonId, studentId: student.studentId } }, include: { feedback: true } });
      if (existing) {
        assertSameEnrollment(existing, student);
        if (existing.html !== input.html || existing.css !== input.css || existing.js !== input.js || existing.reflection !== input.reflection) throw new PortalConflictError("Practice was already submitted for this version");
        return submissionReceipt(existing);
      }
      return submissionReceipt(await tx.learningHubSubmission.create({ data: { lessonId, ...student, ...input }, include: { feedback: true } }));
    });
  },

  async staffIndex(user: AuthUser, offeringId: string): Promise<LearningHubStaffIndex> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, false);
      authorizeStaff(user, offering);
      const lessons = await tx.learningHubLesson.findMany({ where: { offeringId, courseSpecId: offering.courseSpec.id }, orderBy: [{ publishedAt: "desc" }] });
      return { weeks: offering.courseSpec.weeks, versions: lessons.map(versionOf) };
    });
  },

  async publish(user: AuthUser, offeringId: string, input: PublishLearningHubLessonInput): Promise<LearningHubVersion> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, true);
      authorizeStaff(user, offering);
      assertWeek(offering, input.weekId);
      const previous = await latest(tx, offering, input.weekId);
      if ((previous?.version ?? 0) !== input.expectedVersion) throw new PortalConflictError("Lesson changed. Reload before publishing a new version.");
      const row = await tx.learningHubLesson.create({ data: { offeringId, courseSpecId: offering.courseSpec.id, weekId: input.weekId,
        version: input.expectedVersion + 1, content: input.content as Prisma.InputJsonValue, publishedById: user.id } });
      return versionOf(row);
    });
  },

  async staffRoster(user: AuthUser, offeringId: string, lessonId: string): Promise<LearningHubStaffRoster> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, false);
      authorizeStaff(user, offering);
      const lesson = await scopedLesson(tx, offering, lessonId, false);
      const content = contentOf(lesson);
      const [enrollments, readiness, submissions] = await Promise.all([
        tx.enrollment.findMany({ where: { offeringId }, select: { id: true, studentId: true, student: { select: { name: true, studentId: true } } }, orderBy: { student: { name: "asc" } } }),
        tx.learningHubReadiness.findMany({ where: { lessonId } }),
        tx.learningHubSubmission.findMany({ where: { lessonId }, include: { feedback: true } }),
      ]);
      const rosterIds = new Set(enrollments.map((e) => e.id + ":" + e.studentId));
      const eligible = readiness.filter((r) => rosterIds.has(r.enrollmentId + ":" + r.studentId));
      // Current roster projection; historical snapshots remain stored but do not
      // count towards a different enrollment after a roster correction.
      return { lesson: versionOf(lesson),
        questions: content.questions.map((q, i) => ({ concept: q.concept, correctCount: eligible.filter((r) => r.answers[i] === q.correct).length, answeredCount: eligible.length })),
        rows: enrollments.map((e) => {
          const check = eligible.find((r) => r.enrollmentId === e.id && r.studentId === e.studentId);
          const work = submissions.find((r) => r.enrollmentId === e.id && r.studentId === e.studentId);
          return { enrollmentId: e.id, studentName: e.student.name, studentCode: e.student.studentId,
            readiness: check ? { score: check.score, note: check.note, submittedAt: check.submittedAt.toISOString() } : null,
            submission: work ? submissionReceipt(work) : null };
        }),
      };
    });
  },

  async staffSubmission(user: AuthUser, offeringId: string, submissionId: string): Promise<LearningHubStaffSubmission> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, false);
      authorizeStaff(user, offering);
      const row = await tx.learningHubSubmission.findFirst({ where: { id: submissionId, lesson: { offeringId, courseSpecId: offering.courseSpec.id } }, include: { feedback: true } });
      if (!row) throw new PortalNotFoundError("Submission not found");
      return { ...submissionReceipt(row), html: row.html, css: row.css, js: row.js, reflection: row.reflection };
    });
  },

  async feedback(user: AuthUser, offeringId: string, submissionId: string, input: SubmitLearningHubFeedbackInput): Promise<LearningHubPracticeReceipt> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, true);
      authorizeStaff(user, offering);
      const row = await tx.learningHubSubmission.findFirst({ where: { id: submissionId, lesson: { offeringId, courseSpecId: offering.courseSpec.id } }, include: { feedback: true } });
      if (!row) throw new PortalNotFoundError("Submission not found");
      if (row.feedback) {
        if (row.feedback.actorId !== user.id || row.feedback.text !== input.text) throw new PortalConflictError("Feedback was already recorded");
        return submissionReceipt(row);
      }
      const feedback = await tx.learningHubFeedback.create({ data: { submissionId, actorId: user.id, text: input.text } });
      return submissionReceipt({ ...row, feedback });
    });
  },
};
