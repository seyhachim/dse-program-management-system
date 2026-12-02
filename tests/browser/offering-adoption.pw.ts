import { expect, request, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { newRoleContext } from "./auth.ts";

test("#1396 authorized UI binds and activates existing Planned offering with one save and no delivery-record replacement", async ({ browser }, testInfo) => {
  // This fixture deliberately models a legacy row. Never run its writes on a remote database.
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://ci:ci@127.0.0.1:5432/dse_browser?schema=public");
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dse_browser") {
    throw new Error("Offering adoption smoke requires the isolated local dse_browser database");
  }
  const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  const token = process.env.BROWSER_SMOKE_ADMIN_TOKEN;
  if (!token) throw new Error("BROWSER_SMOKE_ADMIN_TOKEN is required");
  const api = await request.newContext({
    baseURL: "http://127.0.0.1:4000",
    extraHTTPHeaders: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const context = await newRoleContext(browser, "admin");
  try {
    const spec = await prisma.courseSpec.findFirstOrThrow({
      where: { reviewStatus: "Approved", course: { code: "CS101", programmeId: "dse" } },
      include: { course: true },
    });
    const lecturer = await prisma.user.findFirstOrThrow({ where: { roleAssignments: { some: { role: { slug: "lecturer" } } } } });
    const student = await prisma.student.findFirstOrThrow({ where: { status: "Active" } });
    const suffix = crypto.randomUUID().slice(0, 8);
    // Retry receives a distinct calendar year; uniqueness is by year range, not label.
    const startYear = 2098 + testInfo.retry;
    const yearLabel = `${startYear}-${startYear + 1}-${suffix}`;
    const base = "/api/programme/programmes/dse/academic-calendar";
    const year = await api.post(`${base}/years`, { data: { label: yearLabel, startYear, endYear: startYear + 1, isCurrent: false } });
    expect(year.ok(), await year.text()).toBeTruthy();
    const yearId = (await year.json()).id as string;
    const calendar = await api.post(`${base}/calendars`, { data: {
      academicYearId: yearId, revisionReason: "Synthetic adoption calendar", studyYears: [1],
      periods: [{ semester: "First", teachingStart: `${startYear}-09-01`, teachingEnd: `${startYear + 1}-01-15` }],
      events: [], sourceTitle: "Synthetic adoption smoke", sourcePublishedAt: `${startYear}-08-01`,
      sourceUrl: null, sourceFileRef: null, sourceNote: "Isolated browser fixture",
    } });
    expect(calendar.ok(), await calendar.text()).toBeTruthy();
    const calendarId = (await calendar.json()).id as string;
    const publish = await api.post(`${base}/calendars/${calendarId}/publish`, { data: {} });
    expect(publish.ok(), await publish.text()).toBeTruthy();
    const periodId = (await publish.json()).periods[0].id as string;

    const create = await api.post("/api/programme/curricula/programmes/dse", { data: {
      code: `ADOPT-${suffix}`, name: "Synthetic adoption curriculum", cohortLabel: "Synthetic cohort",
      intakeYear: 2026, academicYear: "2026-2027",
    } });
    expect(create.ok(), await create.text()).toBeTruthy();
    const versionId = (await create.json()).selectedVersion.id as string;
    const add = await api.post(`/api/programme/curricula/versions/${versionId}/courses`, {
      data: { courseId: spec.courseId, yearLevel: 1, semester: "First", sortOrder: 0 },
    });
    expect(add.ok(), await add.text()).toBeTruthy();
    for (const action of ["submit", "approve"]) {
      const response = await api.post(`/api/programme/curricula/versions/${versionId}/workflow/${action}`, { data: { comment: "Synthetic authorized fixture" } });
      expect(response.ok(), await response.text()).toBeTruthy();
    }
    const placement = await prisma.programmeCurriculumCourse.findFirstOrThrow({ where: { curriculumVersionId: versionId, courseId: spec.courseId } });
    const before = await prisma.offering.create({ data: {
      courseId: spec.courseId, term: `${yearLabel}-S1`, sectionCode: "M1", status: "Planned",
      semester: "First", programmeYear: 1, academicCalendarPeriodId: periodId, lecturerId: lecturer.id,
      meetings: { create: { dayOfWeek: "Monday", startTime: "07:00", endTime: "11:00" } },
      enrollments: { create: { studentId: student.id } },
    }, include: { meetings: true, enrollments: true } });

    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    // Warm the shared Offering list cache, then navigate through the UI so
    // the same query client survives both mutations.
    await page.goto("/offerings");
    const groupRow = page.getByRole("row").filter({ hasText: `${yearLabel}-S1` });
    await expect(groupRow.getByText("Planned", { exact: true })).toBeVisible();
    const openEdit = async () => {
      const expand = groupRow.getByRole("button", { name: "Expand row", exact: true });
      if (await expand.count()) await expand.click();
      await groupRow.locator("xpath=following-sibling::tr[1]").getByRole("button", { name: "Edit Class M1", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/offerings/${before.id}/editimport { expect, request, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { newRoleContext } from "./auth.ts";

test("#1396 authorized UI binds and activates existing Planned offering with one save and no delivery-record replacement", async ({ browser }, testInfo) => {
  // This fixture deliberately models a legacy row. Never run its writes on a remote database.
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://ci:ci@127.0.0.1:5432/dse_browser?schema=public");
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dse_browser") {
    throw new Error("Offering adoption smoke requires the isolated local dse_browser database");
  }
  const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  const token = process.env.BROWSER_SMOKE_ADMIN_TOKEN;
  if (!token) throw new Error("BROWSER_SMOKE_ADMIN_TOKEN is required");
  const api = await request.newContext({
    baseURL: "http://127.0.0.1:4000",
    extraHTTPHeaders: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const context = await newRoleContext(browser, "admin");
  try {
    const spec = await prisma.courseSpec.findFirstOrThrow({
      where: { reviewStatus: "Approved", course: { code: "CS101", programmeId: "dse" } },
      include: { course: true },
    });
    const lecturer = await prisma.user.findFirstOrThrow({ where: { roleAssignments: { some: { role: { slug: "lecturer" } } } } });
    const student = await prisma.student.findFirstOrThrow({ where: { status: "Active" } });
    const suffix = crypto.randomUUID().slice(0, 8);
    // Retry receives a distinct calendar year; uniqueness is by year range, not label.
    const startYear = 2098 + testInfo.retry;
    const yearLabel = `${startYear}-${startYear + 1}-${suffix}`;
    const base = "/api/programme/programmes/dse/academic-calendar";
    const year = await api.post(`${base}/years`, { data: { label: yearLabel, startYear, endYear: startYear + 1, isCurrent: false } });
    expect(year.ok(), await year.text()).toBeTruthy();
    const yearId = (await year.json()).id as string;
    const calendar = await api.post(`${base}/calendars`, { data: {
      academicYearId: yearId, revisionReason: "Synthetic adoption calendar", studyYears: [1],
      periods: [{ semester: "First", teachingStart: `${startYear}-09-01`, teachingEnd: `${startYear + 1}-01-15` }],
      events: [], sourceTitle: "Synthetic adoption smoke", sourcePublishedAt: `${startYear}-08-01`,
      sourceUrl: null, sourceFileRef: null, sourceNote: "Isolated browser fixture",
    } });
    expect(calendar.ok(), await calendar.text()).toBeTruthy();
    const calendarId = (await calendar.json()).id as string;
    const publish = await api.post(`${base}/calendars/${calendarId}/publish`, { data: {} });
    expect(publish.ok(), await publish.text()).toBeTruthy();
    const periodId = (await publish.json()).periods[0].id as string;

    const create = await api.post("/api/programme/curricula/programmes/dse", { data: {
      code: `ADOPT-${suffix}`, name: "Synthetic adoption curriculum", cohortLabel: "Synthetic cohort",
      intakeYear: 2026, academicYear: "2026-2027",
    } });
    expect(create.ok(), await create.text()).toBeTruthy();
    const versionId = (await create.json()).selectedVersion.id as string;
    const add = await api.post(`/api/programme/curricula/versions/${versionId}/courses`, {
      data: { courseId: spec.courseId, yearLevel: 1, semester: "First", sortOrder: 0 },
    });
    expect(add.ok(), await add.text()).toBeTruthy();
    for (const action of ["submit", "approve"]) {
      const response = await api.post(`/api/programme/curricula/versions/${versionId}/workflow/${action}`, { data: { comment: "Synthetic authorized fixture" } });
      expect(response.ok(), await response.text()).toBeTruthy();
    }
    const placement = await prisma.programmeCurriculumCourse.findFirstOrThrow({ where: { curriculumVersionId: versionId, courseId: spec.courseId } });
    const before = await prisma.offering.create({ data: {
      courseId: spec.courseId, term: `${yearLabel}-S1`, sectionCode: "M1", status: "Planned",
      semester: "First", programmeYear: 1, academicCalendarPeriodId: periodId, lecturerId: lecturer.id,
      meetings: { create: { dayOfWeek: "Monday", startTime: "07:00", endTime: "11:00" } },
      enrollments: { create: { studentId: student.id } },
    }, include: { meetings: true, enrollments: true } });

    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
));
    };
    await openEdit();
    const bind = page.getByRole("button", { name: "Bind existing offering", exact: true });
    await expect(bind).toBeVisible();
    await expect(bind).toBeDisabled();
    await page.getByRole("combobox", { name: "Curriculum version", exact: true }).selectOption(versionId, { timeout: 10_000 });
    await expect(page.getByText(/Matching placement: CS101/)).toBeVisible();
    await page.getByRole("combobox", { name: "Approved CourseSpec version", exact: true }).selectOption(spec.id, { timeout: 10_000 });
    await page.getByRole("textbox", { name: "Authorized applicability decision / reason" }).fill("Synthetic programme-authorized decision", { timeout: 10_000 });
    await expect(bind).toBeEnabled();
    const saved = page.waitForResponse((response) =>
      response.request().method() === "POST" && response.url().endsWith(`/curriculum-bound/${before.id}/adopt`), { timeout: 10_000 });
    await bind.click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBeTruthy();
    await expect(page).toHaveURL(/\/offerings$/);
    await expect(page.getByRole("status").filter({ hasText: "binding saved successfully" })).toBeVisible();
    await expect(groupRow.getByText("Planned", { exact: true })).toBeVisible();

    const after = await prisma.offering.findUniqueOrThrow({ where: { id: before.id }, include: { meetings: true, enrollments: true } });
    expect(after.status).toBe("Planned");
    expect(after.courseSpecId).toBe(spec.id);
    expect(after.meetings).toEqual(before.meetings);
    expect(after.enrollments).toEqual(before.enrollments);
    const pin = await api.get(`/api/offerings/curriculum-binding/${before.id}`);
    expect(pin.ok(), await pin.text()).toBeTruthy();
    expect((await pin.json()).curriculumCourseId).toBe(placement.id);
    await openEdit();
    await expect(page.getByRole("button", { name: "Bind existing offering", exact: true })).toHaveCount(0);
    await expect(page.getByText("Edit offering", { exact: true }).first()).toBeVisible();
    const saveChanges = page.getByRole("button", { name: "Save changes", exact: true });
    await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("Active");
    await expect(saveChanges).toBeEnabled();
    const updateResponse = page.waitForResponse((response) =>
      response.request().method() === "PATCH" && response.url().endsWith(`/curriculum-bound/${before.id}`), { timeout: 10_000 });
    await saveChanges.click();
    const update = await updateResponse;
    expect(update.ok(), await update.text()).toBeTruthy();
    const payload = update.request().postDataJSON().offering;
    expect(payload.status).toBe("Active");
    expect(payload.meetings).toBeUndefined();
    expect(payload.coLecturerIds).toBeUndefined();
    const reloaded = await prisma.offering.findUniqueOrThrow({ where: { id: before.id }, include: { meetings: true, enrollments: true } });
    expect(reloaded.meetings).toEqual(before.meetings);
    expect(reloaded.enrollments).toEqual(before.enrollments);
    expect(reloaded.status).toBe("Active");
    expect(reloaded.courseSpecId).toBe(spec.id);
    await expect(page).toHaveURL(/\/offerings$/);
    await expect(page.getByRole("status").filter({ hasText: "activated successfully" })).toBeVisible();
    await expect(groupRow.getByText("Active", { exact: true })).toBeVisible();
  } finally {
    await Promise.allSettled([context.close(), api.dispose(), prisma.$disconnect()]);
  }
});
