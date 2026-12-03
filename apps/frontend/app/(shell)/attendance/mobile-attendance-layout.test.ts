import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { MOBILE_ATTENDANCE_LAYOUT } from "./mobile-attendance-layout";

describe("mobile Attendance layout", () => {
  test("phone controls and primary action are touch-sized", () => {
    expect(MOBILE_ATTENDANCE_LAYOUT.control).toContain("h-11");
    expect(MOBILE_ATTENDANCE_LAYOUT.primaryAction).toContain("h-11");
    expect(MOBILE_ATTENDANCE_LAYOUT.primaryAction).toContain("w-full");
    expect(MOBILE_ATTENDANCE_LAYOUT.secondaryAction).toContain("min-h-11");
  });


  test("keeps the Roll Call context stacked until the primary action can become auto-width", () => {
    expect(MOBILE_ATTENDANCE_LAYOUT.contextHeader).toContain("flex-col");
    expect(MOBILE_ATTENDANCE_LAYOUT.contextHeader).toContain("md:flex-row");
    expect(MOBILE_ATTENDANCE_LAYOUT.contextHeader).toContain("md:items-center");
    expect(MOBILE_ATTENDANCE_LAYOUT.contextHeader).not.toContain("sm:flex-row");
    expect(MOBILE_ATTENDANCE_LAYOUT.primaryAction).toContain("w-full");
    expect(MOBILE_ATTENDANCE_LAYOUT.primaryAction).toContain("md:w-auto");
  });

  test("register and history switch from cards to desktop tables at md", () => {
    expect(MOBILE_ATTENDANCE_LAYOUT.mobileRegister).toContain("md:hidden");
    expect(MOBILE_ATTENDANCE_LAYOUT.mobileHistory).toContain("md:hidden");
    expect(MOBILE_ATTENDANCE_LAYOUT.desktopRegister).toContain("md:block");
    expect(MOBILE_ATTENDANCE_LAYOUT.desktopHistory).toContain("md:block");
  });

  test("phone summary uses two columns and compact page gutters", () => {
    expect(MOBILE_ATTENDANCE_LAYOUT.summary).toContain("grid-cols-2");
    expect(MOBILE_ATTENDANCE_LAYOUT.summary).toContain("xl:grid-cols-6");
    expect(MOBILE_ATTENDANCE_LAYOUT.main).toContain("p-3");
    expect(MOBILE_ATTENDANCE_LAYOUT.main).toContain("sm:p-4");
    expect(MOBILE_ATTENDANCE_LAYOUT.main).toContain("xl:p-5");
  });
});


test("reconciliation and roll call share the responsive context header", () => {
  const client = readFileSync(new URL("./attendance-client.tsx", import.meta.url), "utf8");
  const controls = readFileSync(new URL("./session-reconciliation-controls.tsx", import.meta.url), "utf8");
  const header = client.slice(client.indexOf("<div className={MOBILE_ATTENDANCE_LAYOUT.contextHeader}>"), client.indexOf("<div className=\"grid gap-3 sm:grid-cols-2"));
  expect(header).toContain("<SessionReconciliationControls");
  expect(header).toContain("onClick={startRollCall}");
  expect(header.match(/<div\b/g)?.length).toBe(1);
  expect(controls).toContain("MOBILE_ATTENDANCE_LAYOUT.secondaryAction} w-full shrink-0 md:w-auto");
});
