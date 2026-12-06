import { afterAll, describe, expect, test } from "bun:test";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const describeDb = process.env.UNIVERSITY_CLOSURE_DB_TESTS === "1" ? describe : describe.skip;
afterAll(async () => { await prisma.$disconnect(); });

// Synthetic fixtures only; this suite runs in the dedicated disposable CI DB.
describeDb("UC-R2A closure database foundation", () => {
  test("approval, revision, exact interval/scope, uniqueness and immutable history", async () => {
    const actor = await prisma.user.create({ data: { email: `closure-${crypto.randomUUID()}@example.test`, name: "Closure fixture" } });
    const reviewer = await prisma.user.create({ data: { email: `closure-${crypto.randomUUID()}@example.test`, name: "Closure reviewer fixture" } });
    const year = await prisma.academicYear.upsert({
      where: { programmeId_startYear_endYear: { programmeId: "dse", startYear: 2040, endYear: 2041 } },
      update: {}, create: { programmeId: "dse", label: "2040-2041", startYear: 2040, endYear: 2041 },
    });
    const otherYear = await prisma.academicYear.upsert({
      where: { programmeId_startYear_endYear: { programmeId: "dse", startYear: 2041, endYear: 2042 } },
      update: {}, create: { programmeId: "dse", label: "2041-2042", startYear: 2041, endYear: 2042 },
    });
    const calendar = await prisma.academicCalendar.create({ data: {
      academicYearId: year.id, seriesKey: crypto.randomUUID(), createdById: actor.id,
      sourceTitle: "Synthetic calendar", sourceNote: "Synthetic CI fixture; no real institutional evidence", studyYears: { create: [{ studyYear: 3 }] },
      periods: { create: [{ semester: "First", teachingStart: new Date("2040-09-01"), teachingEnd: new Date("2040-09-30") }] },
    }, include: { periods: true } });
    await prisma.academicCalendar.update({ where: { id: calendar.id }, data: { status: "Published", publishedById: reviewer.id, publishedAt: new Date() } });
    const course = await prisma.course.create({ data: { code: `UC-${crypto.randomUUID()}`, title: "Synthetic course", programmeId: "dse", lecturerId: actor.id } });
    const day = "2040-09-03";
    const weekday = new Date(day + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
    const offering = await prisma.offering.create({ data: {
      courseId: course.id, lecturerId: actor.id, term: year.label + "-S1", status: "Planned",
      academicCalendarPeriodId: calendar.periods[0]!.id, semester: "First", programmeYear: 3,
      meetings: { create: [{ dayOfWeek: weekday, startTime: "09:00", endTime: "11:00" }] },
    }, include: { meetings: true } });
    const occurrence = crypto.randomUUID();
    await prisma.$executeRaw`INSERT INTO "pms_attendance"."TeachingSessionOccurrence"
      (id,"offeringId","offeringMeetingId","sessionDate","scheduledDayOfWeek","scheduledStartTime","scheduledEndTime","scheduledActivityType")
      VALUES (${occurrence},${offering.id},${offering.meetings[0]!.id},${day}::date,${weekday},'09:00','11:00','Lecture')`;
    const start = new Date(day + "T10:00:00+07:00");
    const end = new Date(day + "T12:00:00+07:00");
    async function insert(id: string, revision: number, previous: number | null, academicYear: string,
      status: string, evidence: string | null, from = start, to = end, studyYears = [3]) {
      const reviewed = status === "APPROVED";
      return prisma.$executeRaw`INSERT INTO "pms_attendance"."UniversityClosure"
        ("closureId","revision","previousRevision","academicYearId",title,reason,"startsAt","endsAt","studyYears","status","evidenceRef","createdById","reviewedById","reviewedAt")
        VALUES (${id},${revision},${previous},${academicYear},'Synthetic closure','Synthetic evidence only',
          ${from},${to},${studyYears}::integer[],${status},${evidence},${actor.id},${reviewed ? reviewer.id : null},${reviewed ? new Date() : null})`;
    }
    async function link(id: string, revision: number, minutes: number) {
      return prisma.$executeRaw`INSERT INTO "pms_attendance"."UniversityClosureOccurrence"
        ("closureId","closureRevision","occurrenceId","affectedMinutes","createdById")
        VALUES (${id},${revision},${occurrence},${minutes},${actor.id})`;
    }
    const id = crypto.randomUUID();
    const evidence = "synthetic://notice";
    await expect(insert(id, 1, null, year.id, "DRAFT", null, end, start)).rejects.toThrow();
    await expect(insert(id, 1, null, year.id, "APPROVED", null)).rejects.toThrow();
    await expect(insert(id, 1, null, year.id, "APPROVED", "   ")).rejects.toThrow();
    await expect(insert(id, 1, null, year.id, "DRAFT", null, start, end, [5])).rejects.toThrow();
    await insert(id, 1, null, year.id, "DRAFT", null);
    await expect(link(id, 1, 60)).rejects.toThrow("approved revision");
    await expect(insert(id, 3, 2, year.id, "APPROVED", evidence)).rejects.toThrow();
    await expect(insert(id, 2, 1, otherYear.id, "APPROVED", evidence)).rejects.toThrow();
    await insert(id, 2, 1, year.id, "APPROVED", evidence);
    await expect(link(id, 2, 120)).rejects.toThrow("overlap minutes mismatch");
    await link(id, 2, 60);
    await expect(link(id, 2, 60)).rejects.toThrow();
    const wrongYear = crypto.randomUUID();
    await insert(wrongYear, 1, null, otherYear.id, "APPROVED", evidence);
    await expect(link(wrongYear, 1, 60)).rejects.toThrow("outside academic year");
    const otherProgramme = await prisma.programme.create({ data: {
      id: crypto.randomUUID(), code: `UC-${crypto.randomUUID()}`, name: "Synthetic other programme",
    } });
    const foreignYear = await prisma.academicYear.create({ data: {
      programmeId: otherProgramme.id, label: "2040-2041", startYear: 2040, endYear: 2041,
    } });
    const wrongProgramme = crypto.randomUUID();
    await insert(wrongProgramme, 1, null, foreignYear.id, "APPROVED", evidence);
    await expect(link(wrongProgramme, 1, 60)).rejects.toThrow("outside academic year");
    const wrongStudyYear = crypto.randomUUID();
    await insert(wrongStudyYear, 1, null, year.id, "APPROVED", evidence, start, end, [4]);
    await expect(link(wrongStudyYear, 1, 60)).rejects.toThrow("outside academic year");
    const adjacent = crypto.randomUUID();
    await insert(adjacent, 1, null, year.id, "APPROVED", evidence, new Date(day + "T11:00:00+07:00"), end);
    await expect(link(adjacent, 1, 1)).rejects.toThrow("overlap minutes mismatch");
    const audit = crypto.randomUUID();
    await prisma.$executeRaw`INSERT INTO "pms_attendance"."UniversityClosureAuditEvent"
      (id,"closureId","closureRevision",action,"actorId",reason,"newSnapshot")
      VALUES (${audit},${id},2,'APPROVE',${reviewer.id},'Synthetic review','{}'::jsonb)`;
    await expect(Promise.resolve(prisma.$executeRaw`UPDATE "pms_attendance"."UniversityClosure" SET title='changed' WHERE "closureId"=${id}`)).rejects.toThrow("append-only");
    await expect(Promise.resolve(prisma.$executeRaw`DELETE FROM "pms_attendance"."UniversityClosureOccurrence" WHERE "closureId"=${id}`)).rejects.toThrow("append-only");
    await expect(Promise.resolve(prisma.$executeRaw`DELETE FROM "pms_attendance"."UniversityClosureAuditEvent" WHERE id=${audit}`)).rejects.toThrow("append-only");
    const facts = await prisma.$queryRaw<Array<{ statuses: bigint; registers: bigint; deliveries: bigint }>>`
      SELECT (SELECT count(*) FROM "pms_attendance"."ClassSessionStatus" WHERE "offeringId"=${offering.id}) statuses,
      (SELECT count(*) FROM "pms_attendance"."AttendanceSession" WHERE "offeringId"=${offering.id}) registers,
      (SELECT count(*) FROM "pms_attendance"."TeachingSessionDelivery" WHERE "offeringId"=${offering.id}) deliveries`;
    expect(facts[0]).toEqual({ statuses: 0n, registers: 0n, deliveries: 0n });
  });
});
