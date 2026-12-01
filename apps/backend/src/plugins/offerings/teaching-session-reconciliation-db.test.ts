import { afterAll, describe, expect, test } from "bun:test";
import { PrismaClient } from "@prisma/client";
import type { AuthUser, Role } from "../../core/auth/token.ts";
import {
  ReconciliationAuthorizationError, ReconciliationConflictError, ReconciliationValidationError,
  initialReconciliationState, teachingSessionReconciliationService as service,
} from "./teaching-session-reconciliation-service.ts";
import { classDeliveryService } from "./class-delivery-service.ts";

const dbTestsEnabled = process.env.SESSION_RECONCILIATION_DB_TESTS === "1";
const describeDb = dbTestsEnabled ? describe : describe.skip;
const prisma = new PrismaClient();
const historicalDate = "2020-09-08";
const report = { category: "HELD_ATTENDANCE_MISSING" as const, reason: "Retrospective report", expectedRevision: 0 };

async function actor(role: Role, programmeId: string | null = "dse"): Promise<AuthUser> {
  const user = await prisma.user.create({ data: { email: `reconciliation-${crypto.randomUUID()}@example.test`, name: "Reconciliation fixture" } });
  const roleRow = await prisma.role.findUniqueOrThrow({ where: { slug: role } });
  await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: roleRow.id, programmeId } });
  return { id: user.id, email: user.email, roles: [role], programmeRoles: [{ role, programmeId }] };
}
async function fixture(options: { planned?: boolean; twoMeetings?: boolean; lateAssignment?: boolean } = {}) {
  const lecturer = await actor("lecturer");
  const manager = await actor("program_coordinator");
  const other = await actor("lecturer");
  const course = await prisma.course.create({ data: {
    code: `REC-${crypto.randomUUID()}`, title: "Reconciliation fixture", programmeId: "dse", lecturerId: lecturer.id,
  } });
  let periodId: string | undefined;
  let term = `REC-${crypto.randomUUID()}`;
  if (options.planned) {
    const year = await prisma.academicYear.upsert({
      where: { programmeId_startYear_endYear: { programmeId: "dse", startYear: 2020, endYear: 2021 } },
      update: {}, create: { programmeId: "dse", label: "2020-2021", startYear: 2020, endYear: 2021 },
    });
    // Calendar children must be created while Draft, then the canonical revision
    // published. Exercise the real calendar-linked Offering integrity trigger.
    const calendar = await prisma.academicCalendar.create({
      data: {
        academicYearId: year.id, seriesKey: crypto.randomUUID(), createdById: manager.id,
        sourceTitle: "Synthetic CI calendar", sourceNote: "Isolated test fixture",
        studyYears: { create: [{ studyYear: 4 }] },
        periods: { create: [{ semester: "First", teachingStart: new Date("2020-09-01"), teachingEnd: new Date("2020-09-30") }] },
      },
      include: { periods: true },
    });
    await prisma.academicCalendar.update({ where: { id:calendar.id }, data: {
      status: "Published", publishedById: manager.id, publishedAt: new Date("2020-09-01T00:00:00Z"),
    } });
    periodId = calendar.periods[0]!.id;
    term = year.label + "-S1";
  }
  const offering = await prisma.offering.create({ data: {
    courseId: course.id, lecturerId: lecturer.id, term,
    status: options.planned ? "Planned" : "Active",
    ...(periodId ? { academicCalendarPeriodId: periodId, semester: "First" as const, programmeYear: 4 }
      : { startDate: new Date("2020-09-01"), endDate: new Date("2020-09-30") }),
    coLecturers: { create: [{ lecturerId: other.id }] },
    meetings: { create: [
      { dayOfWeek: "Tuesday", startTime: "09:00", endTime: "11:00", lecturers: { create: {
        lecturerId: lecturer.id, createdAt: new Date(options.lateAssignment ? "2020-09-20" : "2020-09-01"),
      } } },
      ...(options.twoMeetings ? [{ dayOfWeek: "Tuesday", startTime: "13:00", endTime: "15:00" }] : []),
    ] },
  }, include: { meetings: { orderBy: { startTime: "asc" } } } });
  const key = { offeringId: offering.id, meetingId: offering.meetings[0]!.id, date: historicalDate };
  return { lecturer, manager, other, offering, key };
}
afterAll(async () => {
  // Append-only fixture records are intentionally retained in the disposable
  // database. Do not enable this suite against production or a shared database.
  await prisma.$disconnect();
});

describe("reconciliation decision semantics", () => {
  const evidence = { register: "MISSING" as const, officialStatus: null, legacyStatusPresent: false, classOccurred: null,
    deliveryRevision: null, approvedLeave: false, assignmentRecordedBeforeSession: true };
  test("routine explanation is not a delivery or attendance decision", () => {
    expect(initialReconciliationState("HELD_ATTENDANCE_MISSING",evidence)).toBe("EXPLAINED");
    expect(initialReconciliationState("UNKNOWN",evidence)).toBe("UNRESOLVED");
    expect(initialReconciliationState("CANCELLED_REPORTED",evidence)).toBe("REVIEW_REQUIRED");
    expect(initialReconciliationState("HELD_ATTENDANCE_MISSING",{ ...evidence,classOccurred:false })).toBe("REVIEW_REQUIRED");
    expect(initialReconciliationState("HELD_ATTENDANCE_MISSING",{ ...evidence,register:"AMBIGUOUS" })).toBe("REVIEW_REQUIRED");
  });
});

describeDb("lecturer session reconciliation (isolated PostgreSQL)", () => {
  test("read does not materialize an occurrence; submit and retry preserve attendance and official facts", async () => {
    const { lecturer,key,offering } = await fixture({ planned:true });
    expect((await service.get(lecturer,key)).occurrence).toBeNull();
    expect(await classDeliveryService.getTeachingSessionOccurrence(key.offeringId,key.meetingId,key.date)).toBeNull();
    const first = await service.submit(lecturer,key,report);
    expect(first.event.newSnapshot.state).toBe("EXPLAINED");
    expect(first.event.revision).toBe(1);
    expect((await service.submit(lecturer,key,report)).changed).toBe(false);
    expect((await service.get(lecturer,key)).evidence.register).toBe("MISSING");
    const counts = await prisma.$queryRaw<Array<{ registers:bigint; statuses:bigint; deliveries:bigint; leave:bigint }>>`
      SELECT (SELECT count(*) FROM "pms_attendance"."AttendanceSession" WHERE "offeringId"=${offering.id}) registers,
      (SELECT count(*) FROM "pms_attendance"."ClassSessionStatus" WHERE "offeringId"=${offering.id}) statuses,
      (SELECT count(*) FROM "pms_attendance"."TeachingSessionDelivery" WHERE "offeringId"=${offering.id}) deliveries,
      (SELECT count(*) FROM "pms_attendance"."TeachingSessionOccurrence" WHERE "offeringId"=${offering.id} AND "approvedLeaveRequestId" IS NOT NULL) leave
    `;
    expect(counts[0]).toEqual({ registers:0n,statuses:0n,deliveries:0n,leave:0n });
    const persisted = await prisma.offering.findUniqueOrThrow({ where: { id:offering.id } });
    expect(persisted.status).toBe("Planned");
    expect(persisted.courseSpecId).toBeNull();
  });

  test("authorization denies co-lecturer, student, stale grants and wrong-programme staff", async () => {
    const { lecturer,other,key } = await fixture();
    const student = await actor("student");
    const outsider = { ...other, programmeRoles:[{ role:"lecturer" as const, programmeId:"other-programme" }] };
    for (const denied of [other,student,outsider]) {
      await expect(service.submit(denied,key,report)).rejects.toBeInstanceOf(ReconciliationAuthorizationError);
      await expect(service.get(denied,key)).rejects.toBeInstanceOf(ReconciliationAuthorizationError);
    }
    await prisma.userRoleAssignment.deleteMany({ where:{ userId:lecturer.id } });
    await expect(service.submit(lecturer,key,report)).rejects.toBeInstanceOf(ReconciliationAuthorizationError);
    expect(await classDeliveryService.getTeachingSessionOccurrence(key.offeringId,key.meetingId,key.date)).toBeNull();
  });

  test("concurrent writes preserve revisions and an identical retry", async () => {
    const { lecturer,key } = await fixture();
    const results = await Promise.allSettled([
      service.submit(lecturer,key,report),
      service.submit(lecturer,key,{ ...report,reason:"Different claim" }),
    ]);
    expect(results.filter((r)=>r.status==="fulfilled")).toHaveLength(1);
    expect(results.filter((r)=>r.status==="rejected")).toHaveLength(1);
    const prior = (await service.history(lecturer,key))[0]!;
    const revised = await service.submit(lecturer,key,{ ...report,reason:"Revised claim",expectedRevision:1 });
    expect(revised.event.previousSnapshot).toEqual(prior.newSnapshot);
    expect((await service.history(lecturer,key)).map((e)=>e.revision)).toEqual([2,1]);
    expect((await service.history(lecturer,key,2)).map((e)=>e.revision)).toEqual([1]);
    await expect(service.submit(lecturer,key,report)).rejects.toBeInstanceOf(ReconciliationConflictError);
    await expect(prisma.$executeRaw`UPDATE "pms_attendance"."TeachingSessionReconciliationEvent" SET reason='altered' WHERE id=${prior.id}`).rejects.toThrow();
    await expect(prisma.$executeRaw`DELETE FROM "pms_attendance"."TeachingSessionReconciliationEvent" WHERE id=${prior.id}`).rejects.toThrow();
  });

  test("review is independent, preserves the original explanation and is not cancellation approval", async () => {
    const { lecturer,manager,key } = await fixture();
    const first = await service.submit(lecturer,key,{ ...report,category:"CANCELLED_REPORTED" });
    expect(first.event.newSnapshot.state).toBe("REVIEW_REQUIRED");
    const coordinatorRole = await prisma.role.findUniqueOrThrow({ where:{slug:"program_coordinator"} });
    await prisma.userRoleAssignment.create({data:{userId:lecturer.id,roleId:coordinatorRole.id,programmeId:"dse"}});
    const dualRole:AuthUser={...lecturer,roles:["lecturer","program_coordinator"],programmeRoles:[...lecturer.programmeRoles,{role:"program_coordinator",programmeId:"dse"}]};
    const review = { action:"ACKNOWLEDGE" as const, reason:"Explanation reviewed only", expectedRevision:1 };
    await expect(service.review(dualRole,key,review)).rejects.toBeInstanceOf(ReconciliationAuthorizationError);
    const changes = await service.review(manager,key,{ ...review,action:"REQUEST_CHANGES" });
    expect(changes.event.newSnapshot.state).toBe("CHANGES_REQUESTED");
    await expect(service.review(manager,key,{ ...review,expectedRevision:2 })).rejects.toBeInstanceOf(ReconciliationConflictError);
    const revision = await service.submit(lecturer,key,{ ...report,category:"CANCELLED_REPORTED",expectedRevision:2 });
    expect(revision.event.newSnapshot.state).toBe("REVIEW_REQUIRED");
    const reviewed = await service.review(manager,key,{ ...review,expectedRevision:3 });
    expect(reviewed.event.newSnapshot.state).toBe("REVIEWED");
    expect(reviewed.event.newSnapshot.submittedById).toBe(lecturer.id);
    expect((await service.get(manager,key)).evidence.officialStatus).toBeNull();
  });

  test("ambiguous dates, unknown, late assignments and schedule mismatch fail safely", async () => {
    const { lecturer,key } = await fixture({ twoMeetings:true,lateAssignment:true });
    const first = await service.submit(lecturer,key,report);
    expect(first.event.newSnapshot.evidence.register).toBe("AMBIGUOUS");
    expect(first.event.newSnapshot.evidence.assignmentRecordedBeforeSession).toBe(false);
    expect(first.event.newSnapshot.state).toBe("REVIEW_REQUIRED");
    expect((await service.submit(lecturer,key,{ ...report,category:"UNKNOWN",expectedRevision:1 })).event.newSnapshot.state).toBe("UNRESOLVED");
    await expect(service.submit(lecturer,{ ...key,date:"2020-09-09" },report)).rejects.toBeInstanceOf(ReconciliationValidationError);
    await expect(service.submit(lecturer,{ ...key,date:"2020-10-06" },report)).rejects.toBeInstanceOf(ReconciliationValidationError);
  });

  test("saved historical register and official status remain unchanged", async () => {
    const { lecturer,key,manager } = await fixture();
    const occurrence = await classDeliveryService.resolveTeachingSessionOccurrence(key.offeringId,key.meetingId,key.date);
    await classDeliveryService.saveClassSessionStatusForOccurrence(occurrence.id,"Cancelled","Existing official evidence",manager.id);
    const sessionId=crypto.randomUUID();
    await prisma.$executeRaw`INSERT INTO "pms_attendance"."AttendanceSession" (id,"offeringId","sessionDate","createdAt","updatedAt")
      VALUES (${sessionId},${key.offeringId},${key.date}::date,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`;
    const before=await classDeliveryService.getClassSessionStatusForOccurrence(occurrence.id);
    const saved=await service.submit(lecturer,key,report);
    expect(saved.event.newSnapshot.state).toBe("REVIEW_REQUIRED");
    expect(saved.event.newSnapshot.evidence.register).toBe("SAVED");
    expect(await classDeliveryService.getClassSessionStatusForOccurrence(occurrence.id)).toEqual(before);
    const rows=await prisma.$queryRaw<Array<{id:string}>>`SELECT id FROM "pms_attendance"."AttendanceSession" WHERE "offeringId"=${key.offeringId}`;
    expect(rows).toEqual([{id:sessionId}]);
  });
});
