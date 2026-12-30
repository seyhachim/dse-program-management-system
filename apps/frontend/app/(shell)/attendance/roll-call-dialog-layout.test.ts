import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const rollCallDialogSource = readFileSync(
  new URL("./roll-call-dialog-base.tsx", import.meta.url),
  "utf8",
);
const rollCallGuardSource = readFileSync(
  new URL("./roll-call-dialog.tsx", import.meta.url),
  "utf8",
);

const rollCallClientSource = readFileSync(
  new URL("./attendance-client.tsx", import.meta.url),
  "utf8",
);

describe("Roll Call dialog layout", () => {
  test("uses the full viewport for the focused roll-call workflow", () => {
    expect(rollCallDialogSource).toContain("h-[100dvh]");
    expect(rollCallDialogSource).toContain("w-screen");
    expect(rollCallDialogSource).toContain("sm:max-w-none");
    expect(rollCallDialogSource).toContain("rounded-none");
  });

  test("keeps student identity dominant and Khmer name above the Latin name", () => {
    const khmerName = rollCallDialogSource.indexOf("current.studentKhmerName");
    const latinName = rollCallDialogSource.indexOf("{current.studentName}", khmerName);
    expect(khmerName).toBeGreaterThan(-1);
    expect(latinName).toBeGreaterThan(khmerName);
    expect(rollCallDialogSource).toContain("xl:text-6xl");
    expect(rollCallDialogSource).toContain("xl:text-5xl");
    expect(rollCallDialogSource).toContain("max-w-full");
  });

  test("defaults to classroom, gates private content and removes motivational badges", () => {
    expect(rollCallDialogSource).toContain('useState<"classroom" | "lecturer">("classroom")');
    expect(rollCallDialogSource).toContain("window.confirm");
    expect(rollCallDialogSource).toContain("{privateMode ? <>");
    expect(rollCallDialogSource).toContain("<RollCallCourseHistory");
    expect(rollCallDialogSource).not.toContain("history.badges.map");
    expect(rollCallDialogSource).not.toContain("BadgeIcon");
    expect(rollCallDialogSource).not.toContain("Reliable Learner");
    expect(rollCallDialogSource).toContain("privateMode ? selected : undefined");
  });

  test("reads the current student\u0027s private semester note without changing dated marks", () => {
    expect(rollCallClientSource).toContain('semesterNotes={semesterNotesQuery.isSuccess ? semesterNotes : []}');
    expect(rollCallClientSource).toContain('semesterNotesState={semesterNotesQuery.isError ? "error"');
    expect(rollCallGuardSource).toContain('<ActiveRollCallDialog key={contextKey} {...props} />');
    expect(rollCallDialogSource).toContain("item.studentId === currentStudentId");
    expect(rollCallDialogSource).toContain("semesterNotesState === \"ready\"");
    expect(rollCallDialogSource).toContain('data-testid="roll-call-semester-note"');
    expect(rollCallDialogSource).toContain('aria-label="Semester note"');
    expect(rollCallDialogSource).toContain("whitespace-pre-wrap break-words");
    expect(rollCallDialogSource).toContain("Private semester notes are unavailable.");
    expect(rollCallDialogSource).toContain("read-only during roll call");
    expect(rollCallDialogSource).not.toContain("offeringsApi.semesterNotes(");
  });

  test("does not allow a zero-mark roll call to save", () => {
    expect(rollCallDialogSource).toContain("hasAttendanceObservation(records)");
    expect(rollCallDialogSource).toContain(
      "disabled={saving || records.length === 0 || !canSaveAttendance}",
    );
    expect(rollCallDialogSource).toContain(
      "Mark at least one student before saving. Unmarked is not a saved attendance status.",
    );
  });

  test("requires explicit course and class confirmation before mounting active Roll Call", () => {
    expect(rollCallGuardSource).toContain("Confirm class before marking attendance");
    expect(rollCallGuardSource).toContain("You are taking attendance for");
    expect(rollCallGuardSource).toContain("{courseTitle}");
    expect(rollCallGuardSource).toContain("{courseCode}");
    expect(rollCallGuardSource).toContain("Class {sectionCode}");
    expect(rollCallGuardSource).toContain("{weekLabel}");
    expect(rollCallGuardSource).toContain("formatAttendanceDate(date)");
    expect(rollCallGuardSource).toContain("{records.length}");
    expect(rollCallGuardSource).toContain("Start {courseCode} {sectionCode} Roll Call");
    expect(rollCallGuardSource).toContain("confirmedContext === contextKey");
    expect(rollCallGuardSource).toContain("<ActiveRollCallDialog key={contextKey} {...props} />");
  });

  test("keeps cancel non-destructive and shortcuts inactive before confirmation", () => {
    expect(rollCallGuardSource).toContain("onClick={onRequestClose}");
    expect(rollCallGuardSource).toContain(
      "Roll Call shortcuts stay disabled until you confirm.",
    );
    const confirmationCheck = rollCallGuardSource.indexOf(
      "confirmedContext === contextKey",
    );
    const activeDialog = rollCallGuardSource.indexOf(
      "<ActiveRollCallDialog key={contextKey} {...props} />",
    );
    expect(confirmationCheck).toBeGreaterThan(-1);
    expect(activeDialog).toBeGreaterThan(confirmationCheck);
  });
});

