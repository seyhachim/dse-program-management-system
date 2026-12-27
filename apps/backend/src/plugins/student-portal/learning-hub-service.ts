import { Prisma, type LearningHubLesson, type LearningHubReadiness, type LearningHubSubmission, type LearningHubFeedback, type LearningHubLibraryVersion as LibraryRow } from "@prisma/client";
import {
  LearningHubLessonContentSchema, learningHubOfferingEnabled,
  type LearningHubLessonContent, type LearningHubStudentContent, type LearningHubVersion,
  type LearningHubReadinessReceipt, type LearningHubPracticeReceipt, type LearningHubStudentWeek,
  type LearningHubStaffIndex, type LearningHubStaffRoster, type LearningHubStaffSubmission,
  type LearningHubLibraryVersion, type LearningHubLibraryDetail, type LearningHubPublicationTarget, type PublishLearningHubBatchInput,
  type PublishLearningHubLessonInput, type SubmitLearningHubReadinessInput,
  type SubmitLearningHubPracticeInput, type SubmitLearningHubFeedbackInput,
} from "@dse-pms/shared-types";
import { hasAnyRoleInProgramme, type AuthUser } from "../../core/auth/token.ts";
import { prisma } from "../../core/db/prisma.ts";
import { PortalAccessError, PortalConflictError, PortalNotFoundError, studentPortalService } from "./service.ts";

type Tx = Prisma.TransactionClient;
type StudentIdentity = { enrollmentId: string; studentId: string };

export function pilotEnabled(offeringId: string, configured = process.env.LEARNING_HUB_PILOT_OFFERING_ID): boolean {
  return learningHubOfferingEnabled(offeringId, configured);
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
      id: true, status: true, courseId: true, lecturerId: true, term: true, sectionCode: true,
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
  return { id: row.id, weekId: row.weekId, version: row.version, title: contentOf(row).title, publishedAt: row.publishedAt.toISOString(), libraryVersionId: row.libraryVersionId,
    schedule: row.opensAt && row.readinessDueAt && row.practiceDueAt ? { opensAt: row.opensAt.toISOString(), readinessDueAt: row.readinessDueAt.toISOString(), practiceDueAt: row.practiceDueAt.toISOString() } : null };
}
function readinessReceipt(row: LearningHubReadiness, content: LearningHubLessonContent): LearningHubReadinessReceipt {
  return { score: row.score, total: 5, note: row.note, submittedAt: row.submittedAt.toISOString(),
    results: content.questions.map((q, i) => ({ correct: row.answers[i] === q.correct, explanation: q.explanation })),
  };
}
function submissionReceipt(row: LearningHubSubmission & { feedback: LearningHubFeedback | null }): LearningHubPracticeReceipt {
  return { id: row.id, submittedAt: row.submittedAt.toISOString(), feedback: row.feedback?.text ?? null };
}
async function latest(tx: Tx, offering: Scope, weekId: string, releasedAt?: Date) {
  return tx.learningHubLesson.findFirst({ where: { offeringId: offering.id, courseSpecId: offering.courseSpec.id, weekId,
    ...(releasedAt ? { OR: [{ opensAt: null }, { opensAt: { lte: releasedAt } }] } : {}) }, orderBy: { version: "desc" } });
}
export function isSubmissionOpen(opensAt: Date | null, dueAt: Date | null, now: Date): boolean {
  return (!opensAt || opensAt <= now) && (!dueAt || dueAt > now);
}
export function windowsOverlap(previousDueAt: Date | null, nextOpensAt: Date): boolean {
  return previousDueAt !== null && previousDueAt > nextOpensAt;
}
function assertSubmissionOpen(lesson: LearningHubLesson, type: "readiness" | "practice") {
  if (!isSubmissionOpen(lesson.opensAt, type === "readiness" ? lesson.readinessDueAt : lesson.practiceDueAt, new Date()))
    throw new PortalConflictError("This submission window is closed");
}
function libraryVersionOf(row: LibraryRow & { week: { week: number; topic: string } }): LearningHubLibraryVersion {
  return { id: row.id, courseSpecId: row.courseSpecId, weekId: row.weekId, week: row.week.week,
    topic: row.week.topic, version: row.version, title: LearningHubLessonContentSchema.parse(row.content).title, createdAt: row.createdAt.toISOString() };
}
async function libraryRow(tx: Tx, offering: Scope, id: string) {
  const row = await tx.learningHubLibraryVersion.findFirst({ where: { id, courseId: offering.courseId }, include: { week: { select: { week: true, topic: true } } } });
  if (!row) throw new PortalNotFoundError("Library lesson version not found");
  return row;
}
async function publicationTargets(tx: Tx, user: AuthUser, anchor: Scope): Promise<LearningHubPublicationTarget[]> {
  const candidates = await tx.offering.findMany({ where: { courseId: anchor.courseId, status: "Active",
    courseSpec: { is: { reviewStatus: "Approved", courseId: anchor.courseId } } },
    select: { id: true }, orderBy: [{ term: "desc" }, { sectionCode: "asc" }] });
  const result: LearningHubPublicationTarget[] = [];
  for (const candidate of candidates) {
    if (!pilotEnabled(candidate.id)) continue;
    const offering = await scope(tx, candidate.id, false);
    if (!canManageLearningHub(user, offering)) continue;
    const records = await tx.learningHubLesson.groupBy({ by: ["weekId"], where: { offeringId: offering.id, courseSpecId: offering.courseSpec.id }, _max: { version: true } });
    result.push({ offeringId: offering.id, term: offering.term, sectionCode: offering.sectionCode, courseSpecId: offering.courseSpec.id,
      weeks: offering.courseSpec.weeks.map((w) => ({ ...w, latestVersion: records.find((r) => r.weekId === w.id)?._max.version ?? 0 })) });
  }
  return result;
}
async function scopedLesson(tx: Tx, offering: Scope, lessonId: string, currentOnly: boolean) {
  const lesson = await tx.learningHubLesson.findFirst({ where: { id: lessonId, offeringId: offering.id, courseSpecId: offering.courseSpec.id } });
  if (!lesson) throw new PortalNotFoundError("Lesson not found");
  if (currentOnly && (await latest(tx, offering, lesson.weekId, new Date()))?.id !== lesson.id) throw new PortalConflictError("This lesson version has been replaced. Reload the current lesson.");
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
      const row = await latest(tx, offering, weekId, new Date());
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
      assertSubmissionOpen(lesson, "readiness");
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
      const lesson = await scopedLesson(tx, offering, lessonId, true);
      const readiness = await tx.learningHubReadiness.findFirst({ where: { lessonId, ...student } });
      if (!readiness) throw new PortalConflictError("Complete the readiness check for this lesson version first");
      const existing = await tx.learningHubSubmission.findUnique({ where: { lessonId_studentId: { lessonId, studentId: student.studentId } }, include: { feedback: true } });
      if (existing) {
        assertSameEnrollment(existing, student);
        if (existing.html !== input.html || existing.css !== input.css || existing.js !== input.js || existing.reflection !== input.reflection) throw new PortalConflictError("Practice was already submitted for this version");
        return submissionReceipt(existing);
      }
      assertSubmissionOpen(lesson, "practice");
      return submissionReceipt(await tx.learningHubSubmission.create({ data: { lessonId, ...student, ...input }, include: { feedback: true } }));
    });
  },

  async staffIndex(user: AuthUser, offeringId: string): Promise<LearningHubStaffIndex> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, false);
      authorizeStaff(user, offering);
      const lessons = await tx.learningHubLesson.findMany({ where: { offeringId, courseSpecId: offering.courseSpec.id }, orderBy: [{ publishedAt: "desc" }] });
      const library = await tx.learningHubLibraryVersion.findMany({ where: { courseId: offering.courseId },
        include: { week: { select: { week: true, topic: true } } }, orderBy: [{ createdAt: "desc" }] });
      const targets = await publicationTargets(tx, user, offering);
      return { weeks: offering.courseSpec.weeks, versions: lessons.map(versionOf), library: library.map(libraryVersionOf), targets };
    });
  },

  async libraryDetail(user: AuthUser, offeringId: string, id: string): Promise<LearningHubLibraryDetail> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, false);
      authorizeStaff(user, offering);
      const row = await libraryRow(tx, offering, id);
      return { ...libraryVersionOf(row), content: LearningHubLessonContentSchema.parse(row.content) };
    });
  },

  async createLibraryVersion(user: AuthUser, offeringId: string, input: PublishLearningHubLessonInput): Promise<LearningHubLibraryVersion> {
    return prisma.$transaction(async (tx) => {
      const offering = await scope(tx, offeringId, true);
      authorizeStaff(user, offering);
      assertWeek(offering, input.weekId);
      await tx.$queryRaw`SELECT id FROM "Course" WHERE id=${offering.courseId} FOR UPDATE`;
      const previous = await tx.learningHubLibraryVersion.findFirst({ where: { courseId: offering.courseId,
        courseSpecId: offering.courseSpec.id, weekId: input.weekId }, orderBy: { version: "desc" } });
      if ((previous?.version ?? 0) !== input.expectedVersion) throw new PortalConflictError("Library changed. Reload before creating a version.");
      const row = await tx.learningHubLibraryVersion.create({ data: { courseId: offering.courseId, courseSpecId: offering.courseSpec.id, weekId: input.weekId,
        version: input.expectedVersion + 1, content: input.content as Prisma.InputJsonValue, createdById: user.id },
        include: { week: { select: { week: true, topic: true } } } });
      return libraryVersionOf(row);
    });
  },

  async publishBatch(user: AuthUser, offeringId: string, input: PublishLearningHubBatchInput): Promise<LearningHubVersion[]> {
    return prisma.$transaction(async (tx) => {
      // Lock all involved offerings in stable order; authorize every destination before writing.
      const ids = [...new Set([offeringId, ...input.targets.map((t) => t.offeringId)])].sort();
      const scopes = new Map<string, Scope>();
      for (const id of ids) {
        const offering = await scope(tx, id, true);
        authorizeStaff(user, offering);
        scopes.set(id, offering);
      }
      const anchor = scopes.get(offeringId)!;
      const library = await libraryRow(tx, anchor, input.libraryVersionId);
      const content = LearningHubLessonContentSchema.parse(library.content);
      const publications: LearningHubVersion[] = [];
      for (const target of input.targets) {
        const offering = scopes.get(target.offeringId)!;
        if (offering.courseId !== anchor.courseId) throw new PortalNotFoundError("Target is outside the library course");
        assertWeek(offering, target.weekId);
        const previous = await latest(tx, offering, target.weekId);
        if ((previous?.version ?? 0) !== target.expectedVersion) throw new PortalConflictError("A class publication changed. Reload all targets.");
        const opensAt = new Date(target.schedule.opensAt);
        const readinessDueAt = new Date(target.schedule.readinessDueAt);
        const practiceDueAt = new Date(target.schedule.practiceDueAt);
        if (!(opensAt < readinessDueAt && readinessDueAt < practiceDueAt && readinessDueAt > new Date()))
          throw new PortalConflictError("Select increasing schedule times with a future readiness deadline");
        if (previous && windowsOverlap(previous.practiceDueAt, opensAt))
          throw new PortalConflictError("A class already has an overlapping publication window");
        const row = await tx.learningHubLesson.create({ data: { offeringId: offering.id, courseSpecId: offering.courseSpec.id, weekId: target.weekId,
          version: target.expectedVersion + 1, content: content as Prisma.InputJsonValue, publishedById: user.id,
          libraryVersionId: library.id, opensAt, readinessDueAt, practiceDueAt } });
        publications.push(versionOf(row));
      }
      return publications;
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
