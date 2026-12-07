import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { newRoleContext } from "./auth.ts";

// ATT-R5.1: synthetic course-pattern pilots through the real browser, API and
// disposable PostgreSQL database. Never write to an actual academic offering.
const scenarios = [
  { code: "DSS301", section: "M2", day: "Thursday", date: "2020-09-03", start: "08:30", end: "10:00", width: 390 },
  { code: "AIE401", section: "E1", day: "Tuesday", date: "2020-09-01", start: "16:30", end: "20:30", width: 1280 },
  { code: "TSA301", section: "M1", day: "Monday", date: "2020-09-07", start: "07:00", end: "11:00", width: 1280, historical: true },
] as const;

for (const scenario of scenarios) {
  test(`ATT-R5.1 ${scenario.code} ${scenario.section} synthetic lecturer explanation preserves attendance`, async ({ browser }) => {
    test.skip(!process.env.CI, "Runs only in the isolated authenticated browser CI job");
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dse_browser" || process.env.AUTH_MODE !== "dev") {
      throw new Error("Reconciliation pilot requires local disposable dse_browser and dev authentication");
    }
    const token = process.env.BROWSER_SMOKE_LECTURER_TOKEN;
    if (!token) throw new Error("Missing isolated lecturer test token");
    const { sub: lecturerId } = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8")) as { sub: string };
    const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    const context = await newRoleContext(browser, "lecturer");
    try {
      const lecturer = await prisma.user.findUniqueOrThrow({ where: { id: lecturerId } });
      const student = await prisma.student.findFirstOrThrow({ where: { status: "Active" } });
      const suffix = crypto.randomUUID().slice(0, 8);
      const course = await prisma.course.create({ data: {
        code: `REC-${scenario.code}-${suffix}`, title: "Synthetic reconciliation pilot", programmeId: "dse", lecturerId: lecturer.id,
      } });
      const offering = await prisma.offering.create({ data: {
        courseId: course.id, lecturerId: lecturer.id, term: `REC-${suffix}`, sectionCode: scenario.section,
        status: "Active", startDate: new Date("2020-09-01"), endDate: new Date("2020-09-30"),
        enrollments: { create: { studentId: student.id } },
        meetings: { create: {
          dayOfWeek: scenario.day, startTime: scenario.start, endTime: scenario.end,
          lecturers: { create: { lecturerId: lecturer.id, createdAt: new Date("2020-08-01") } },
        } },
      }, include: { meetings: true, enrollments: true } });
      const meetingId = offering.meetings[0]!.id;
      const counts = () => prisma.$queryRaw<Array<{ registers: bigint; statuses: bigint; deliveries: bigint; approvedLeave: bigint }>>`
        SELECT (SELECT count(*) FROM "pms_attendance"."AttendanceSession" WHERE "offeringId"=${offering.id}) registers,
          (SELECT count(*) FROM "pms_attendance"."ClassSessionStatus" WHERE "offeringId"=${offering.id}) statuses,
          (SELECT count(*) FROM "pms_attendance"."TeachingSessionDelivery" WHERE "offeringId"=${offering.id}) deliveries,
          (SELECT count(*) FROM "pms_attendance"."TeachingSessionOccurrence" WHERE "offeringId"=${offering.id} AND "approvedLeaveRequestId" IS NOT NULL) "approvedLeave"
      `;
      const historical = "historical" in scenario;
      if (historical) {
        const occurrenceId = crypto.randomUUID();
        await prisma.$executeRaw`INSERT INTO "pms_attendance"."TeachingSessionOccurrence"
          (id,"offeringId","offeringMeetingId","sessionDate","scheduledDayOfWeek","scheduledStartTime","scheduledEndTime","scheduledActivityType","createdAt","updatedAt")
          VALUES (${occurrenceId},${offering.id},${meetingId},${scenario.date}::date,${scenario.day},${scenario.start},${scenario.end},${offering.meetings[0]!.activityType},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`;
        await prisma.$executeRaw`INSERT INTO "pms_attendance"."ClassSessionStatus"
          (id,"offeringId",date,status,reason,"recordedById","recordedAt","updatedAt","occurrenceId")
          VALUES (${crypto.randomUUID()},${offering.id},${scenario.date}::date,'Holiday','Synthetic historical holiday',${lecturer.id},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,${occurrenceId})`;
      }
      const before = await counts();
      expect(before).toEqual([{ registers: 0n, statuses: historical ? 1n : 0n, deliveries: 0n, approvedLeave: 0n }]);
      const page = await context.newPage();
      let batchReads = 0, detailReads = 0;
      page.on("request", (request) => {
        if (request.url().endsWith(`/api/offerings/${offering.id}/reconciliation/overview`) && request.method() === "POST") batchReads++;
        if (request.url().includes(`/api/offerings/${offering.id}/meetings/`) && request.url().endsWith("/reconciliation") && request.method() === "GET") detailReads++;
      });
      await page.setViewportSize({ width: scenario.width, height: 900 });
      const openHistoricalSession = async () => {
        await page.goto("/attendance");
        await expect(page.getByRole("button", { name: "Start Roll Call" })).toBeVisible();
        await page.locator('input[type="date"]').fill(scenario.date);
        await page.locator("select").first().selectOption(offering.id);
        await expect(page.getByRole("button", { name: "Reconcile Session" })).toBeEnabled();
        await expect(page.getByText("0 / 16 weeks recorded")).toBeVisible();
      };
      const week = page.getByRole("group", { name: "16-week attendance record progress" });
      const explanation = page.getByRole("dialog", { name: "Reconcile Teaching Session" });
      const resource = `/api/offerings/${offering.id}/meetings/${meetingId}/occurrences/${scenario.date}/reconciliation`;
      const firstReason = "Synthetic pilot: teaching held; register unavailable.";
      const revisedReason = "Synthetic pilot: register unavailable after checking the records.";
      await openHistoricalSession();
      if (historical) {
        await expect(week.getByRole("button", { name: /Week 1:.*Explanation recorded/ })).toHaveClass(/bg-violet-600/);
        expect(batchReads).toBe(1);
        expect(detailReads).toBe(0);
        await page.getByRole("button", { name: "Reconcile Session" }).click();
        await expect(explanation.getByText("Synthetic historical holiday")).toBeVisible();
        await explanation.getByRole("button", { name: "Close" }).click();
        expect(await counts()).toEqual(before);
        const events = await prisma.$queryRaw<Array<{count:bigint}>>`SELECT count(*) FROM "pms_attendance"."TeachingSessionReconciliationEvent" e JOIN "pms_attendance"."TeachingSessionOccurrence" o ON o.id=e."occurrenceId" WHERE o."offeringId"=${offering.id}`;
        expect(events[0]?.count).toBe(0n);
        return;
      }
      await expect(week.getByRole("button", { name: /Week 1: Missing attendance/ })).toBeVisible();
      expect(batchReads).toBe(1);
      expect(detailReads).toBe(0);
      await page.getByRole("button", { name: "Reconcile Session" }).click();
      await expect(explanation.getByRole("button", { name: "Save explanation" })).toBeDisabled();
      const reason = explanation.getByRole("textbox", { name: "Reason (required)" });
      await reason.fill(firstReason);
      const save = async (expectedRevision: number) => {
        const pending = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().endsWith(resource));
        await explanation.getByRole("button", { name: "Save explanation" }).click();
        const response = await pending;
        expect(response.ok(), await response.text()).toBeTruthy();
        expect(response.request().postDataJSON().expectedRevision).toBe(expectedRevision);
        await expect(explanation.getByText("Explanation saved. No student attendance was changed.")).toBeVisible();
        await expect(explanation.getByText(/Register: MISSING · EXPLAINED/)).toBeVisible();
        await explanation.getByRole("button", { name: "Close" }).click();
        await expect(week.getByRole("button", { name: /Week 1:.*Explanation recorded/ })).toBeVisible();
        await expect(page.getByText("0 / 16 weeks recorded")).toBeVisible();
      };
      await save(0);
      await openHistoricalSession();
      await page.getByRole("button", { name: "Reconcile Session" }).click();
      await expect(reason).toHaveValue(firstReason);
      await reason.fill(revisedReason);
      await save(1);
      await openHistoricalSession();
      await page.getByRole("button", { name: "Reconcile Session" }).click();
      await expect(reason).toHaveValue(revisedReason);
      await expect(explanation.getByText(/Register: MISSING · EXPLAINED/)).toBeVisible();
      await explanation.getByRole("button", { name: "Close" }).click();
      expect(await counts()).toEqual(before);
      const after = await prisma.offering.findUniqueOrThrow({ where: { id: offering.id }, include: { meetings: true, enrollments: true } });
      expect(after).toEqual(offering);
      const revisions = await prisma.$queryRaw<Array<{ revision: number; reason: string }>>`
        SELECT e.revision, e.reason FROM "pms_attendance"."TeachingSessionReconciliationEvent" e
        JOIN "pms_attendance"."TeachingSessionOccurrence" o ON o.id = e."occurrenceId"
        WHERE o."offeringId" = ${offering.id} ORDER BY e.revision
      `;
      expect(revisions).toEqual([{ revision: 1, reason: firstReason }, { revision: 2, reason: revisedReason }]);
    } finally {
      // Append-only fixture history stays in the disposable CI database.
      await Promise.allSettled([context.close(), prisma.$disconnect()]);
    }
  });
}
