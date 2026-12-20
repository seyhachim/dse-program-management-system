import { describe, expect, test } from "bun:test";
import {
  attendanceWeekOverview, selectableAttendanceWeeks,
  type AttendanceWeekOffering,
} from "./attendance-week-progress";

const thursdayClass: AttendanceWeekOffering = {
  startDate: "2026-09-14",
  endDate: "2027-01-03",
  meetings: [{ dayOfWeek: "Thursday" }],
};

function saved(...dates: string[]) {
  return dates.map((date) => ({ date }));
}

describe("attendance weekly progress", () => {
  test("draws the effective period and only offers Week 1 through the current teaching week", () => {
    const overview = attendanceWeekOverview(thursdayClass, [], "2026-10-15");
    expect(overview.currentWeek).toBe(5);
    expect(overview.weeks).toHaveLength(16);
    expect(selectableAttendanceWeeks(overview).map((item) => item.week)).toEqual([1, 2, 3, 4, 5]);
    expect(overview.weeks[5]?.status).toBe("future");
    expect(overview.weeks[5]?.targetDate).toBe("2026-10-22");
  });

  test("green means the actual scheduled date is in the saved session history", () => {
    const overview = attendanceWeekOverview(thursdayClass, saved("2026-09-17", "2026-10-15"), "2026-10-16");
    expect(overview.weeks[0]).toMatchObject({ status: "saved", saved: 1, dates: ["2026-09-17"] });
    expect(overview.weeks[1]).toMatchObject({ status: "missing", saved: 0, dates: ["2026-09-24"] });
    expect(overview.weeks[4]).toMatchObject({ status: "saved", saved: 1, dates: ["2026-10-15"] });
  });

  test("today's unsaved teaching date is current, not incorrectly flagged as a past absence", () => {
    const onTeachingDay = attendanceWeekOverview(thursdayClass, [], "2026-10-15");
    expect(onTeachingDay.weeks[4]).toMatchObject({ status: "current", targetDate: "2026-10-15" });
    const beforeTeachingDay = attendanceWeekOverview(thursdayClass, [], "2026-10-14");
    expect(beforeTeachingDay.weeks[4]?.status).toBe("current");
    const afterTeachingDay = attendanceWeekOverview(thursdayClass, [], "2026-10-16");
    expect(afterTeachingDay.weeks[4]?.status).toBe("missing");
  });

  test("one of two scheduled days saved is still missing evidence, with navigation to the missing day", () => {
    const twice = { ...thursdayClass, meetings: [{ dayOfWeek: "Monday" }, { dayOfWeek: "Thursday" }] } as AttendanceWeekOffering;
    const overview = attendanceWeekOverview(twice, saved("2026-10-12"), "2026-10-16");
    expect(overview.weeks[4]).toMatchObject({
      status: "missing",
      dates: ["2026-10-12", "2026-10-15"],
      saved: 1,
      targetDate: "2026-10-15",
    });
    const complete = attendanceWeekOverview(twice, saved("2026-10-12", "2026-10-15"), "2026-10-16");
    expect(complete.weeks[4]?.status).toBe("saved");
  });

  test("only meeting days inside effective start and end dates are actionable", () => {
    const ended = { ...thursdayClass, endDate: "2026-10-02" };
    const overview = attendanceWeekOverview(ended, [], "2026-10-16");
    expect(overview.currentWeek).toBe(3);
    expect(overview.weeks[2]?.dates).toEqual(["2026-10-01"]);
    expect(overview.weeks).toHaveLength(3);
    expect(selectableAttendanceWeeks(overview).map((item) => item.week)).toEqual([1, 2, 3]);
  });

  test("before semester starts, the selector is empty and future segments stay neutral", () => {
    const overview = attendanceWeekOverview(thursdayClass, [], "2026-09-01");
    expect(overview.currentWeek).toBe(0);
    expect(selectableAttendanceWeeks(overview)).toEqual([]);
    expect(overview.weeks[0]?.status).toBe("future");
  });

  test("date parsing is strict and malformed/absent periods have no selectable weeks", () => {
    for (const offering of [
      { ...thursdayClass, startDate: null },
      { ...thursdayClass, endDate: null },
      { ...thursdayClass, startDate: "2026-02-30" },
      { ...thursdayClass, endDate: "2026-09-01" },
    ]) {
      expect(attendanceWeekOverview(offering, [], "2026-10-15")).toEqual({ currentWeek: 0, weeks: [] });
    }
    expect(attendanceWeekOverview(thursdayClass, [], "2026-13-01").weeks).toEqual([]);
  });

  test("selection stays bounded to this Offering's last week", () => {
    const overview = attendanceWeekOverview(thursdayClass, [], "2027-04-30");
    expect(overview.currentWeek).toBe(16);
    expect(overview.weeks).toHaveLength(16);
    expect(selectableAttendanceWeeks(overview)).toHaveLength(16);
  });

  for (const [weeks, endDate, lastMeeting] of [
    [15, "2026-12-27", "2026-12-24"],
    [16, "2027-01-03", "2026-12-31"],
    [17, "2027-01-10", "2027-01-07"],
    [18, "2027-01-16", "2027-01-14"],
    [19, "2027-01-23", "2027-01-21"],
  ] as const) {
    test(`derives ${weeks} weeks, including saved final-week attendance`, () => {
      const offering = { ...thursdayClass, endDate };
      const before = attendanceWeekOverview(offering, [], "2026-09-13");
      expect(before.weeks).toHaveLength(weeks);
      expect(before.currentWeek).toBe(0);
      expect(selectableAttendanceWeeks(before)).toEqual([]);
      const active = attendanceWeekOverview(offering, [], lastMeeting);
      expect(active.currentWeek).toBe(weeks);
      expect(active.weeks.at(-1)).toMatchObject({ week: weeks, targetDate: lastMeeting, status: "current" });
      const history = saved(lastMeeting);
      const after = attendanceWeekOverview(offering, history, "2027-04-30");
      expect(after.currentWeek).toBe(weeks);
      expect(after.weeks).toHaveLength(weeks);
      expect(after.weeks.at(-1)).toMatchObject({ week: weeks, dates: [lastMeeting], saved: 1, status: "saved" });
      expect(selectableAttendanceWeeks(after)).toHaveLength(weeks);
      expect(history).toEqual(saved(lastMeeting));
    });
  }

  test("partial final week without its recurring meeting is neutral and not actionable", () => {
    const overview = attendanceWeekOverview({ ...thursdayClass, endDate: "2027-01-04" }, [], "2027-01-06");
    expect(overview.currentWeek).toBe(17);
    expect(overview.weeks).toHaveLength(17);
    expect(overview.weeks.at(-1)).toMatchObject({ week: 17, dates: [], status: "no-class", targetDate: null });
  });

  test("single-day periods include their one calendar week; no meetings remain neutral", () => {
    const offering = { ...thursdayClass, endDate: thursdayClass.startDate, meetings: [] };
    const overview = attendanceWeekOverview(offering, [], "2026-09-15");
    expect(overview.currentWeek).toBe(1);
    expect(overview.weeks).toEqual([{ week: 1, dates: [], saved: 0, status: "no-class", targetDate: null }]);
  });

  test("unscheduled ad hoc dates do not claim a normal recurring class was recorded", () => {
    const overview = attendanceWeekOverview(thursdayClass, saved("2026-10-13"), "2026-10-16");
    expect(overview.weeks[4]).toMatchObject({ saved: 0, status: "missing", dates: ["2026-10-15"] });
  });
});
