import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  ReconciliationEventViewSchema, ReconciliationSessionKeySchema,
  ReconciliationSnapshotSchema, SubmitSessionReconciliationSchema,
  ReviewSessionReconciliationSchema, ReconciliationEvidenceSchema,
  TeachingSessionOccurrenceViewSchema, ReconciliationOverviewRequestSchema, reconciliationSessionIndicator,
  type ReconciliationOverviewItem,
  type ReconciliationAction, type ReconciliationCategory, type ReconciliationEvidence,
  type ReconciliationEventView, type ReconciliationSessionKey, type ReconciliationSnapshot,
  type ReconciliationState, type ReviewSessionReconciliation, type SessionReconciliationView,
  type SessionReconciliationMutationResult, type SubmitSessionReconciliation,
  type TeachingSessionOccurrenceView,
} from "@dse-pms/shared-types";
import { hasAnyRoleInProgramme, type AuthUser, type Role } from "../../core/auth/token.ts";
import { prisma } from "../../core/db/prisma.ts";
import { classDeliveryService } from "./class-delivery-service.ts";

export class ReconciliationNotFoundError extends Error {}
export class ReconciliationAuthorizationError extends Error {}
export class ReconciliationValidationError extends Error {}
export class ReconciliationConflictError extends Error {}

type Tx = Prisma.TransactionClient;
type OfferingRow = {
  programmeId: string; status: string; startDate: Date | null; endDate: Date | null;
  teachingStart: Date | null; teachingEnd: Date | null; calendarStatus: string | null;
};
type MeetingRow = { dayOfWeek: string; startTime: string; endTime: string; room: string | null; activityType: string };
type OccurrenceRow = {
  id: string; offeringId: string; offeringMeetingId: string; sessionDate: Date;
  scheduledDayOfWeek: string; scheduledStartTime: string; scheduledEndTime: string;
  scheduledRoom: string | null; scheduledActivityType: string; createdAt: Date; updatedAt: Date;
  approvedLeaveRequestId: string | null;
};
type EventRow = Omit<ReconciliationEventView, "createdAt" | "newSnapshot" | "previousSnapshot"> & {
  createdAt: Date; newSnapshot: unknown; previousSnapshot: unknown;
};
const MANAGERS: Role[] = ["admin", "program_coordinator"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const isoDate = (value: Date) => value.toISOString().slice(0, 10);

function eventView(row: EventRow): ReconciliationEventView {
  return ReconciliationEventViewSchema.parse({ ...row, createdAt: row.createdAt.toISOString() });
}
function occurrenceView(row: OccurrenceRow): TeachingSessionOccurrenceView {
  return TeachingSessionOccurrenceViewSchema.parse({
    ...row, date: isoDate(row.sessionDate),
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  });
}
function scheduledInstant(date: string, time: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new ReconciliationValidationError("Invalid scheduled session time");
  }
  return Date.parse(date + "T" + time + ":00+07:00");
}
function parseKey(input: ReconciliationSessionKey): ReconciliationSessionKey {
  const parsed = ReconciliationSessionKeySchema.safeParse(input);
  if (!parsed.success) throw new ReconciliationValidationError("Invalid exact teaching session");
  return parsed.data;
}

async function offeringAccess(tx: Tx, user: AuthUser, offeringId: string, write: boolean) {
  const [offering] = await tx.$queryRaw<OfferingRow[]>`
    SELECT c."programmeId", o."status"::text AS status, o."startDate", o."endDate",
           p."teachingStart", p."teachingEnd", cal."status"::text AS "calendarStatus"
    FROM "Offering" o JOIN "Course" c ON c.id=o."courseId"
    LEFT JOIN "AcademicCalendarPeriod" p ON p.id=o."academicCalendarPeriodId"
    LEFT JOIN "AcademicCalendar" cal ON cal.id=p."calendarId"
    WHERE o.id=${offeringId}
    ${write ? Prisma.sql`FOR SHARE OF o,c` : Prisma.empty}
  `;
  if (!offering) throw new ReconciliationNotFoundError("Offering not found");

  // The request's authenticated grants and current persisted grants must both
  // authorize the action. Lock the actual grant/assignment on mutations.
  const grants = await tx.$queryRaw<Array<{ slug: string; programmeId: string | null }>>`
    SELECT r.slug, a."programmeId" FROM "UserRoleAssignment" a
    JOIN "Role" r ON r.id=a."roleId" AND r.active=true
    WHERE a."userId"=${user.id}
      AND (a."programmeId"=${offering.programmeId} OR (a."programmeId" IS NULL AND r.slug='admin'))
      AND r.slug IN ('admin','program_coordinator','lecturer')
    ${write ? Prisma.sql`FOR SHARE OF a,r` : Prisma.empty}
  `;
  const manager = MANAGERS.some((role) =>
    hasAnyRoleInProgramme(user, [role], offering.programmeId)
    && grants.some((g) => g.slug === role),
  );
  const lecturer = hasAnyRoleInProgramme(user, ["lecturer"], offering.programmeId)
    && grants.some((g) => g.slug === "lecturer");
  if (!manager && !lecturer) throw new ReconciliationAuthorizationError("Staff session access required");
  return { offering, manager, lecturer };
}

async function access(tx: Tx, user: AuthUser, key: ReconciliationSessionKey, write: boolean) {
  const { offering, manager, lecturer } = await offeringAccess(tx,user,key.offeringId,write);
  const [meeting] = await tx.$queryRaw<MeetingRow[]>`
    SELECT m."dayOfWeek",m."startTime",m."endTime",m.room,m."activityType"
    FROM "OfferingMeeting" m WHERE m.id=${key.meetingId} AND m."offeringId"=${key.offeringId}
    ${write ? Prisma.sql`FOR SHARE OF m` : Prisma.empty}
  `;
  const [assignment] = meeting && lecturer
    ? await tx.$queryRaw<Array<{ createdAt: Date }>>`
        SELECT ml."createdAt" FROM "OfferingMeetingLecturer" ml
        WHERE ml."meetingId"=${key.meetingId} AND ml."lecturerId"=${user.id}
        ${write ? Prisma.sql`FOR SHARE OF ml` : Prisma.empty}
      ` : [];
  if (!manager && !assignment) {
    throw new ReconciliationAuthorizationError("Exact meeting lecturer assignment required");
  }

  const [existing] = await tx.$queryRaw<OccurrenceRow[]>`
    SELECT * FROM "pms_attendance"."TeachingSessionOccurrence"
    WHERE "offeringId"=${key.offeringId} AND "offeringMeetingId"=${key.meetingId}
      AND "sessionDate"=${key.date}::date
    ${write ? Prisma.sql`FOR UPDATE` : Prisma.empty}
  `;
  // Previously materialized schedule snapshots remain readable after edits.
  // Never synthesize a missing historical meeting from a different meeting.
  if (!existing) {
    if (!meeting) throw new ReconciliationNotFoundError("Exact teaching meeting not found");
    const start = offering.teachingStart ?? offering.startDate;
    const end = offering.teachingEnd ?? offering.endDate;
    if (!start || !end || key.date < isoDate(start) || key.date > isoDate(end)
      || WEEKDAYS[new Date(key.date + "T00:00:00Z").getUTCDay()] !== meeting.dayOfWeek) {
      throw new ReconciliationValidationError("Date does not match the teaching period and recurring meeting");
    }
    if (offering.status === "Planned" && offering.calendarStatus !== "Published") {
      throw new ReconciliationValidationError("Planned offering requires its published academic calendar");
    }
  }
  const startTime = existing?.scheduledStartTime ?? meeting!.startTime;
  const endTime = existing?.scheduledEndTime ?? meeting!.endTime;
  const startInstant = scheduledInstant(key.date, startTime);
  const endInstant = scheduledInstant(key.date, endTime);
  if (endInstant <= startInstant) throw new ReconciliationValidationError("Invalid scheduled duration");
  return {
    existing, manager, assigned: Boolean(assignment), startTime, endTime,
    ended: endInstant <= Date.now(),
    assignmentRecordedBeforeSession: Boolean(assignment && assignment.createdAt.getTime() <= startInstant),
  };
}

async function evidence(
  tx: Tx, key: ReconciliationSessionKey, occurrenceId: string | null,
  assignmentRecordedBeforeSession: boolean,
): Promise<ReconciliationEvidence> {
  // Date-level registers cannot be assigned to one of multiple same-day meetings.
  // Include historical occurrence snapshots as well as the current timetable.
  const [row] = await tx.$queryRaw<Array<{
    candidates: bigint; registerSaved: boolean; officialStatus: string | null;
    legacyStatusPresent: boolean; classOccurred: boolean | null;
    deliveryRevision: number | null; approvedLeave: boolean;
  }>>`
    SELECT
      (SELECT count(*) FROM (
        SELECT id FROM "OfferingMeeting" WHERE "offeringId"=${key.offeringId}
          AND "dayOfWeek"=${WEEKDAYS[new Date(key.date + "T00:00:00Z").getUTCDay()]}
        UNION SELECT "offeringMeetingId" FROM "pms_attendance"."TeachingSessionOccurrence"
          WHERE "offeringId"=${key.offeringId} AND "sessionDate"=${key.date}::date
      ) candidates) AS candidates,
      EXISTS(SELECT 1 FROM "pms_attendance"."AttendanceSession"
        WHERE "offeringId"=${key.offeringId} AND "sessionDate"=${key.date}::date) AS "registerSaved",
      (SELECT status FROM "pms_attendance"."ClassSessionStatus" WHERE "occurrenceId"=${occurrenceId}) AS "officialStatus",
      EXISTS(SELECT 1 FROM "pms_attendance"."ClassSessionStatus" WHERE "offeringId"=${key.offeringId}
        AND date=${key.date}::date AND "occurrenceId" IS NULL) AS "legacyStatusPresent",
      (SELECT "classOccurred" FROM "pms_attendance"."TeachingSessionDelivery" WHERE "occurrenceId"=${occurrenceId}) AS "classOccurred",
      (SELECT revision FROM "pms_attendance"."TeachingSessionDelivery" WHERE "occurrenceId"=${occurrenceId}) AS "deliveryRevision",
      EXISTS(SELECT 1 FROM "pms_attendance"."TeachingSessionOccurrence" o
        JOIN "pms_attendance"."TeachingLeaveRequest" l ON l.id=o."approvedLeaveRequestId"
        WHERE o.id=${occurrenceId} AND l.status='APPROVED') AS "approvedLeave"
  `;
  if (!row) throw new Error("Session evidence unavailable");
  return ReconciliationEvidenceSchema.parse({
    register: Number(row.candidates) !== 1 ? "AMBIGUOUS" : row.registerSaved ? "SAVED" : "MISSING",
    officialStatus: row.officialStatus, legacyStatusPresent: row.legacyStatusPresent,
    classOccurred: row.classOccurred, deliveryRevision: row.deliveryRevision,
    approvedLeave: row.approvedLeave, assignmentRecordedBeforeSession,
  });
}

export function initialReconciliationState(category: ReconciliationCategory, e: ReconciliationEvidence): ReconciliationState {
  if (category === "UNKNOWN") return "UNRESOLVED";
  if (category !== "HELD_ATTENDANCE_MISSING") return "REVIEW_REQUIRED";
  if (e.register !== "MISSING" || e.classOccurred === false || e.approvedLeave
    || e.legacyStatusPresent || (e.officialStatus !== null && e.officialStatus !== "Scheduled")
    || !e.assignmentRecordedBeforeSession) return "REVIEW_REQUIRED";
  return "EXPLAINED";
}

async function latest(tx: Tx, occurrenceId: string | null): Promise<ReconciliationEventView | null> {
  if (!occurrenceId) return null;
  const [row] = await tx.$queryRaw<EventRow[]>`
    SELECT * FROM "pms_attendance"."TeachingSessionReconciliationEvent"
    WHERE "occurrenceId"=${occurrenceId} ORDER BY revision DESC LIMIT 1
  `;
  return row ? eventView(row) : null;
}
function comparableEvidence(e: ReconciliationEvidence): string {
  // Assignment provenance is per author; a reviewer is not a second lecturer.
  return JSON.stringify([e.register,e.officialStatus,e.legacyStatusPresent,e.classOccurred,e.deliveryRevision,e.approvedLeave]);
}

function retryOrConflict(
  current: ReconciliationEventView | null, expected: number, actorId: string,
  action: ReconciliationAction, reason: string, category?: ReconciliationCategory,
): SessionReconciliationMutationResult | null {
  const revision = current?.revision ?? 0;
  if (revision === expected) return null;
  if (current && revision === expected + 1 && current.actorId === actorId
    && current.action === action && current.reason === reason
    && (category === undefined || current.category === category)) {
    return { event: current, changed: false };
  }
  throw new ReconciliationConflictError("Session explanation changed; reload before saving");
}

async function append(
  tx: Tx, occurrenceId: string, current: ReconciliationEventView | null,
  action: ReconciliationAction, actorId: string, reason: string, next: ReconciliationSnapshot,
): Promise<SessionReconciliationMutationResult> {
  const snapshot = ReconciliationSnapshotSchema.parse(next);
  const revision = (current?.revision ?? 0) + 1;
  if (revision > 2147483647) throw new ReconciliationConflictError("Revision limit reached");
  const previousJson = current ? JSON.stringify(current.newSnapshot) : null;
  const [row] = await tx.$queryRaw<EventRow[]>`
    INSERT INTO "pms_attendance"."TeachingSessionReconciliationEvent"
      (id,"occurrenceId",revision,action,category,reason,"actorId","previousSnapshot","newSnapshot")
    VALUES (${randomUUID()},${occurrenceId},${revision},${action},${snapshot.category},${reason},${actorId},
      ${previousJson}::jsonb,${JSON.stringify(snapshot)}::jsonb)
    RETURNING *
  `;
  if (!row) throw new Error("Session explanation was not persisted");
  return { event: eventView(row), changed: true };
}

export const teachingSessionReconciliationService = {

  /** One authorized, set-based read per offering; no private reason text in the response. */
  async overview(user: AuthUser, offeringId: string, inputs: ReconciliationSessionKey[]): Promise<ReconciliationOverviewItem[]> {
    const parsed = ReconciliationOverviewRequestSchema.safeParse({ sessions: inputs });
    if (!parsed.success || parsed.data.sessions.some((key) => key.offeringId !== offeringId)) {
      throw new ReconciliationValidationError("Invalid reconciliation overview");
    }
    const keys = parsed.data.sessions;
    if (new Set(keys.map((key) => JSON.stringify([key.meetingId,key.date]))).size !== keys.length) {
      throw new ReconciliationValidationError("Duplicate exact teaching session");
    }
    return prisma.$transaction(async (tx) => {
      const { offering, manager, lecturer } = await offeringAccess(tx,user,offeringId,false);
      const requested = keys.map((key) => ({ meetingId:key.meetingId,date:key.date,
        weekday:WEEKDAYS[new Date(key.date+"T00:00:00Z").getUTCDay()] }));
      const rows = await tx.$queryRaw<Array<{
        meetingId:string; date:string; weekday:string; meetingDay:string | null;
        occurrenceId:string | null; startTime:string | null; endTime:string | null;
        candidates:bigint; registerSaved:boolean; officialStatus:string | null;
        legacyStatusPresent:boolean; classOccurred:boolean | null; deliveryRevision:number | null;
        approvedLeave:boolean; snapshot:unknown; historicalReason:string | null;
      }>>`
        WITH requested AS (
          SELECT * FROM jsonb_to_recordset(${JSON.stringify(requested)}::jsonb)
            AS r("meetingId" text, date text, weekday text)
        )
        SELECT r."meetingId",r.date,r.weekday,m."dayOfWeek" AS "meetingDay",
          o.id AS "occurrenceId",COALESCE(o."scheduledStartTime",m."startTime") AS "startTime",
          COALESCE(o."scheduledEndTime",m."endTime") AS "endTime",
          (SELECT count(*) FROM (
            SELECT id FROM "OfferingMeeting" WHERE "offeringId"=${offeringId} AND "dayOfWeek"=r.weekday
            UNION SELECT "offeringMeetingId" FROM "pms_attendance"."TeachingSessionOccurrence"
              WHERE "offeringId"=${offeringId} AND "sessionDate"=r.date::date
          ) candidates) AS candidates,
          EXISTS(SELECT 1 FROM "pms_attendance"."AttendanceSession" WHERE "offeringId"=${offeringId}
            AND "sessionDate"=r.date::date) AS "registerSaved",
          s.status::text AS "officialStatus",
          EXISTS(SELECT 1 FROM "pms_attendance"."ClassSessionStatus" WHERE "offeringId"=${offeringId}
            AND date=r.date::date AND "occurrenceId" IS NULL) AS "legacyStatusPresent",
          d."classOccurred",d.revision AS "deliveryRevision",
          EXISTS(SELECT 1 FROM "pms_attendance"."TeachingLeaveRequest" l
            WHERE l.id=o."approvedLeaveRequestId" AND l.status='APPROVED') AS "approvedLeave",
          e."newSnapshot" AS snapshot,
          CASE WHEN s."offeringId"=${offeringId} AND s.date=r.date::date AND s.status::text<>'Scheduled'
            THEN s.reason ELSE NULL END AS "historicalReason"
        FROM requested r
        LEFT JOIN "OfferingMeeting" m ON m.id=r."meetingId" AND m."offeringId"=${offeringId}
        LEFT JOIN "pms_attendance"."TeachingSessionOccurrence" o ON o."offeringId"=${offeringId}
          AND o."offeringMeetingId"=r."meetingId" AND o."sessionDate"=r.date::date
        LEFT JOIN "pms_attendance"."ClassSessionStatus" s ON s."occurrenceId"=o.id
        LEFT JOIN "pms_attendance"."TeachingSessionDelivery" d ON d."occurrenceId"=o.id
        LEFT JOIN LATERAL (
          SELECT "newSnapshot" FROM "pms_attendance"."TeachingSessionReconciliationEvent"
          WHERE "occurrenceId"=o.id ORDER BY revision DESC LIMIT 1
        ) e ON true
        WHERE ${manager} OR (${lecturer} AND m.id IS NOT NULL AND EXISTS (
          SELECT 1 FROM "OfferingMeetingLecturer" ml WHERE ml."meetingId"=m.id AND ml."lecturerId"=${user.id}
        ))
      `;
      const result: ReconciliationOverviewItem[] = [];
      for (const row of rows) {
        // Match detail read identity/schedule checks; do not materialize missing occurrences.
        if (!row.occurrenceId) {
          const start = offering.teachingStart ?? offering.startDate;
          const end = offering.teachingEnd ?? offering.endDate;
          if (!start || !end || row.date < isoDate(start) || row.date > isoDate(end)
            || row.weekday !== row.meetingDay || (offering.status === "Planned" && offering.calendarStatus !== "Published")) continue;
        }
        if (!row.startTime || !row.endTime) continue;
        const startInstant = scheduledInstant(row.date,row.startTime);
        const endInstant = scheduledInstant(row.date,row.endTime);
        if (endInstant <= startInstant) continue;
        const e = ReconciliationEvidenceSchema.parse({
          register:Number(row.candidates)!==1 ? "AMBIGUOUS" : row.registerSaved ? "SAVED" : "MISSING",
          officialStatus:row.officialStatus,legacyStatusPresent:row.legacyStatusPresent,
          classOccurred:row.classOccurred,deliveryRevision:row.deliveryRevision,approvedLeave:row.approvedLeave,
          // Assignment provenance is intentionally excluded by comparableEvidence.
          assignmentRecordedBeforeSession:false,
        });
        const snapshot = row.snapshot == null ? null : ReconciliationSnapshotSchema.parse(row.snapshot);
        const indicator = reconciliationSessionIndicator(e,snapshot?.state ?? null,
          snapshot !== null && comparableEvidence(e)!==comparableEvidence(snapshot.evidence),
          endInstant <= Date.now() ? row.historicalReason : null);
        result.push({ key:{ offeringId,meetingId:row.meetingId,date:row.date },indicator });
      }
      return result;
    });
  },
  async get(user: AuthUser, input: ReconciliationSessionKey): Promise<SessionReconciliationView> {
    const key = parseKey(input);
    return prisma.$transaction(async (tx) => {
      const a = await access(tx,user,key,false);
      const current = await latest(tx,a.existing?.id ?? null);
      const e = await evidence(tx,key,a.existing?.id ?? null,a.assignmentRecordedBeforeSession);
      // Historical official status is already persisted. Read its exact linked reason
      // without manufacturing an event or attaching date-only legacy records.
      const [historical] = !current && a.ended && a.existing && e.officialStatus !== null && e.officialStatus !== "Scheduled"
        ? await tx.$queryRaw<Array<{ reason: string | null }>>`
            SELECT reason FROM "pms_attendance"."ClassSessionStatus"
            WHERE "occurrenceId"=${a.existing.id} AND "offeringId"=${key.offeringId}
              AND date=${key.date}::date AND status::text=${e.officialStatus}
          ` : [];
      return {
        key, occurrence: a.existing ? occurrenceView(a.existing) : null,
        scheduledStartTime: a.startTime, scheduledEndTime: a.endTime,
        evidence: e, current, historicalStatusReason: historical?.reason ?? null,
        evidenceChanged: current !== null && comparableEvidence(e) !== comparableEvidence(current.newSnapshot.evidence),
        canSubmit: a.assigned && a.ended && (!current || current.newSnapshot.submittedById === user.id),
        canReview: a.manager && a.ended && current !== null && current.newSnapshot.submittedById !== user.id
          && current.newSnapshot.state !== "UNRESOLVED",
      };
    });
  },
  async submit(user: AuthUser, input: ReconciliationSessionKey, body: SubmitSessionReconciliation): Promise<SessionReconciliationMutationResult> {
    const key = parseKey(input);
    const parsed = SubmitSessionReconciliationSchema.safeParse(body);
    if (!parsed.success) throw new ReconciliationValidationError("Invalid session explanation");
    const data = parsed.data;
    return prisma.$transaction(async (tx) => {
      const a = await access(tx,user,key,true);
      if (!a.assigned) throw new ReconciliationAuthorizationError("Only the assigned meeting lecturer can report a session");
      if (!a.ended) throw new ReconciliationValidationError("The scheduled session has not ended");
      // Reuse canonical resolution in this transaction, without linking or
      // modifying legacy evidence as a side effect of a retrospective claim.
      const occurrence = a.existing ? occurrenceView(a.existing)
        : await classDeliveryService.resolveTeachingSessionOccurrence(key.offeringId,key.meetingId,key.date,tx,false);
      // Serialize reconciliation revisions on the exact canonical occurrence.
      await tx.$queryRaw`
        SELECT id FROM "pms_attendance"."TeachingSessionOccurrence"
        WHERE id=${occurrence.id} FOR UPDATE
      `;
      const current = await latest(tx,occurrence.id);
      if (current && current.newSnapshot.submittedById !== user.id) {
        throw new ReconciliationAuthorizationError("Another lecturer authored this explanation; request programme review");
      }
      const retry = retryOrConflict(current,data.expectedRevision,user.id,"SUBMIT",data.reason,data.category);
      if (retry) return retry;
      const e = await evidence(tx,key,occurrence.id,a.assignmentRecordedBeforeSession);
      const next: ReconciliationSnapshot = {
        category: data.category, reason: data.reason, state: initialReconciliationState(data.category,e),
        submittedById: user.id, reviewReason: null, evidence: e,
      };
      // An unchanged routine submission must not create duplicate events.
      if (current?.action === "SUBMIT" && JSON.stringify(current.newSnapshot) === JSON.stringify(next)) {
        return { event: current, changed: false };
      }
      return append(tx,occurrence.id,current,"SUBMIT",user.id,data.reason,next);
    });
  },
  async review(user: AuthUser, input: ReconciliationSessionKey, body: ReviewSessionReconciliation): Promise<SessionReconciliationMutationResult> {
    const key = parseKey(input);
    const parsed = ReviewSessionReconciliationSchema.safeParse(body);
    if (!parsed.success) throw new ReconciliationValidationError("Invalid explanation review");
    const data = parsed.data;
    return prisma.$transaction(async (tx) => {
      const a = await access(tx,user,key,true);
      if (!a.manager) throw new ReconciliationAuthorizationError("Programme reviewer permission required");
      if (!a.existing || !a.ended) throw new ReconciliationConflictError("No ended occurrence to review");
      const current = await latest(tx,a.existing.id);
      if (!current) throw new ReconciliationConflictError("No explanation to review");
      if (current.newSnapshot.submittedById === user.id) {
        throw new ReconciliationAuthorizationError("You cannot review your own session explanation");
      }
      const retry = retryOrConflict(current,data.expectedRevision,user.id,data.action,data.reason);
      if (retry) return retry;
      if (current.newSnapshot.state === "UNRESOLVED") {
        throw new ReconciliationConflictError("Unknown session remains unresolved");
      }
      if (current.newSnapshot.state === "CHANGES_REQUESTED" && data.action === "ACKNOWLEDGE") {
        throw new ReconciliationConflictError("Await the lecturer's revised explanation");
      }
      const state: ReconciliationState = data.action === "ACKNOWLEDGE" ? "REVIEWED"
        : data.action === "DISPUTE" ? "DISPUTED" : "CHANGES_REQUESTED";
      const e = await evidence(tx,key,a.existing.id,current.newSnapshot.evidence.assignmentRecordedBeforeSession);
      const next: ReconciliationSnapshot = { ...current.newSnapshot, state, reviewReason: data.reason, evidence: e };
      if (current.action === data.action && current.actorId === user.id && JSON.stringify(current.newSnapshot) === JSON.stringify(next)) {
        return { event: current, changed: false };
      }
      return append(tx,a.existing.id,current,data.action,user.id,data.reason,next);
    });
  },
  async history(user: AuthUser, input: ReconciliationSessionKey, beforeRevision = 2147483647): Promise<ReconciliationEventView[]> {
    const key = parseKey(input);
    if (!Number.isSafeInteger(beforeRevision) || beforeRevision < 1 || beforeRevision > 2147483647) {
      throw new ReconciliationValidationError("Invalid history cursor");
    }
    return prisma.$transaction(async (tx) => {
      const a = await access(tx,user,key,false);
      if (!a.existing) return [];
      const rows = await tx.$queryRaw<EventRow[]>`
        SELECT * FROM "pms_attendance"."TeachingSessionReconciliationEvent"
        WHERE "occurrenceId"=${a.existing.id} AND revision < ${beforeRevision}
        ORDER BY revision DESC LIMIT 100
      `;
      return rows.map(eventView);
    });
  },
};
