import { PrismaClient } from "@prisma/client";

// Dedicated fresh, local browser-CI database only. Never run against staging or production.
const db = new URL(process.env.DATABASE_URL ?? "");
if (process.env.LEARNING_HUB_BROWSER_TESTS !== "1" || db.hostname !== "127.0.0.1" || db.pathname !== "/dse_learning_hub_browser_test") {
  throw new Error("Learning Hub browser fixtures require the dedicated isolated local database");
}
const prisma = new PrismaClient();
try {
  const programme = await prisma.programme.findFirstOrThrow();
  const lecturer = await prisma.user.findUniqueOrThrow({ where: { email: "lecturer@dse.dev" } });
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: "student" } });
  const course = await prisma.course.create({ data: { code: "WEF201", title: "Synthetic Web Engineering", programmeId: programme.id } });
  const spec = await prisma.courseSpec.create({ data: { courseId: course.id, reviewStatus: "Approved" } });
  await prisma.courseSpecWeek.create({ data: { id: "ilh-ci-week", courseSpecId: spec.id, order: 0, week: 1, topic: "Synthetic HTML foundations" } });
  await prisma.courseSpecWeek.create({ data: { id: "ilh-ci-week-2", courseSpecId: spec.id, order: 1, week: 2, topic: "Synthetic CSS foundations" } });
  // Synthetic approved-spec resources exercise the real portal API and UI.
  await prisma.courseSpecResource.createMany({ data: [
    { courseSpecId: spec.id, order: 0, resourceType: "TEXTBOOK", title: "Synthetic textbook", kind: "REQUIRED" },
    { courseSpecId: spec.id, order: 1, section: "Reference", resourceType: "", title: "Synthetic reference book", kind: "RECOMMENDED", authors: "Example Author", publisher: "Example Press", year: "2025", isbn: "9781234567897" },
    { courseSpecId: spec.id, order: 2, section: "Reference", resourceType: "", title: "Synthetic web reference", url: "https://example.org/reference" },
    { courseSpecId: spec.id, order: 3, resourceType: "SOFTWARE_TOOL", title: "Synthetic editor", url: "https://example.org/editor" },
    { courseSpecId: spec.id, order: 4, resourceType: "LECTURE_SLIDES", title: "Synthetic slides " + "x".repeat(180), notes: "Long token " + "y".repeat(180) },
    { courseSpecId: spec.id, order: 5, resourceType: "AI tool", title: "Synthetic AI practice", notes: "Optional; verify generated output." },
    { courseSpecId: spec.id, order: 6, resourceType: "Legacy type", title: "Synthetic legacy resource", url: "javascript:alert(1)" },
  ] });
  for (const section of ["A", "B"]) {
    const offering = await prisma.offering.create({ data: { id: "ilh-ci-class-" + section.toLowerCase(), courseId: course.id,
      courseSpecId: spec.id, lecturerId: lecturer.id, term: "ILH-CI", sectionCode: section, status: "Active", capacity: 10 } });
    const email = "ilh-ci-student-" + section.toLowerCase() + "@dse.invalid";
    const user = await prisma.user.create({ data: { name: "Synthetic student " + section, email } });
    await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id, programmeId: programme.id } });
    const student = await prisma.student.create({ data: { userId: user.id, email, name: user.name, status: "Active" } });
    await prisma.enrollment.create({ data: { offeringId: offering.id, studentId: student.id } });
  }
  console.log("Created two synthetic Learning Hub classes with distinct students");
} finally {
  await prisma.$disconnect();
}
