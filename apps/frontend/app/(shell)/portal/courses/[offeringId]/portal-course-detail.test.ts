import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const courseSource = readFileSync(new URL("./portal-course.tsx", import.meta.url), "utf8");
const attendanceSource = readFileSync(
  new URL("./portal-course-attendance.tsx", import.meta.url),
  "utf8",
);

describe("Student Course Detail tabs", () => {
  test("keeps the richer tab set visible without a horizontal scrollbar", () => {
    for (const tab of [
      ["overview", "Overview"],
      ["attendance", "Attendance"],
      ["weekly-notes", "Weekly Notes"],
      ["learning", "Learning"],
      ["assessments", "Assessments"],
      ["grades", "Grades"],
      ["resources", "Resources"],
    ] as const) {
      expect(courseSource).toContain(`value="${tab[0]}"`);
      expect(courseSource).toContain(tab[1]);
    }
    expect(courseSource).toContain('aria-label="Course sections"');
    expect(courseSource).toContain("flex h-auto w-full flex-wrap");
    expect(courseSource).toContain("group-data-horizontal/tabs:h-auto");
    expect(courseSource).toContain("const COURSE_TAB_CLASS");
    expect(courseSource).toContain("data-active:bg-primary/10");
    expect(courseSource).not.toContain("overflow-x-auto");
  });

  test("moves the course description into Overview and removes the global warning", () => {
    const overview = courseSource.indexOf('<TabsContent value="overview"');
    const description = courseSource.indexOf('title="Course description"');
    expect(overview).toBeGreaterThan(-1);
    expect(description).toBeGreaterThan(overview);
    expect(courseSource).toContain(
      'data.description || "Course description is not available yet."',
    );
    expect(courseSource).not.toContain("Detailed course learning content is not available yet");
  });

  test("uses neutral in-tab states instead of hiding optional tabs", () => {
    expect(courseSource).toContain("Learning details will appear here when published course information is available.");
    expect(courseSource).not.toContain("course specification");
    expect(courseSource).toContain("Assessment details are not available yet. They will appear here when they are published.");
    expect(courseSource).toContain("Grades are not available yet. Published results will appear here when they are released.");
    expect(courseSource).toContain("Learning resources are not available yet. They will appear here when they are published.");
  });

  test("resources uses accessible grouped disclosures in the existing tab", () => {
    const resourcesSource = readFileSync(new URL("./portal-course-resources.tsx", import.meta.url), "utf8");
    expect(courseSource).toContain("<PortalCourseResources resources={data.resources} />");
    expect(resourcesSource).toContain("<details");
    expect(resourcesSource).toContain("<summary");
    expect(resourcesSource).toContain("safeResourceUrl(item.url)");
    expect(resourcesSource).toContain('rel="noopener noreferrer"');
    expect(resourcesSource).not.toContain("href={item.url}");
  });

  test("attendance is self-scoped and read-only in the student UI", () => {
    expect(courseSource).toContain("<PortalCourseAttendance offeringId={offeringId} />");
    expect(attendanceSource).toContain("Your attendance");
    expect(attendanceSource).toContain("Attendance is read-only and shows only your record");
    expect(attendanceSource).not.toContain("row.note");
    expect(attendanceSource).not.toContain("studentId");
    expect(attendanceSource).not.toContain("sessionId");
    expect(attendanceSource).not.toContain("permissionPendingSince");
  });

  test("attendance tab emphasizes the rate and makes status evidence easy to scan", () => {
    expect(attendanceSource).toContain('role="progressbar"');
    expect(attendanceSource).toContain('aria-label="Attendance rate"');
    expect(attendanceSource).toContain("Session breakdown");
    expect(attendanceSource).toContain("attendedSessions");
    expect(attendanceSource).toContain("AttendanceStatusPill");
    for (const status of ["Present", "Late", "Absent", "Excused", "Pending"]) {
      expect(attendanceSource).toContain(status);
    }
    expect(attendanceSource).toContain("bg-emerald-50");
    expect(attendanceSource).toContain("bg-amber-50");
    expect(attendanceSource).toContain("bg-rose-50");
    expect(attendanceSource).toContain("bg-sky-50");
    expect(attendanceSource).toContain("bg-violet-50");
  });

  test("attendance history keeps a clear empty state and responsive session count", () => {
    expect(attendanceSource).toContain("Attendance history");
    expect(attendanceSource).toContain("Your recorded status for each class session.");
    expect(attendanceSource).toContain("No attendance recorded yet");
    expect(attendanceSource).toContain("Your attendance history will appear here after a class register is saved.");
    expect(attendanceSource).toContain('data.history.length === 1 ? "session" : "sessions"');
  });

  test("grades remain downstream of published assessment results", () => {
    expect(courseSource).toContain("const publishedResults = data.assessments.filter((item) => item.result)");
    expect(courseSource).toContain("data.courseGradeComplete && data.totalCourseGrade !== null");
    expect(courseSource).toContain("A final course grade is shown only when the full configured grade is complete.");
  });
});
