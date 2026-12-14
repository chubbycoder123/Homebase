import { describe, expect, it } from "vitest";
import type { FocusSession } from "./stats";
import { focusStats, recordSession, sanitizeSessions } from "./stats";

const now = new Date(2026, 9, 16, 15, 0); // Fri Oct 16, 3 PM
const at = (day: number, hour: number, minutes: number, course = "CHEM 202"): FocusSession => ({ endedAt: new Date(2026, 9, day, hour).getTime(), minutes, course });

describe("focusStats", () => {
  it("adds up today, this week (from Monday), and each class", () => {
    const sessions = [at(11, 10, 25), at(12, 10, 25, "MATH 231"), at(14, 9, 50), at(16, 9, 25), at(16, 11, 25, "")];
    const stats = focusStats(sessions, now);
    expect(stats.todayMinutes).toBe(50);
    expect(stats.weekMinutes).toBe(125); // Sunday the 11th was last week
    expect(stats.byCourse).toEqual([
      { course: "CHEM 202", minutes: 75 },
      { course: "MATH 231", minutes: 25 },
      { course: "", minutes: 25 },
    ]);
  });

  it("counts a streak of days in a row, which isn't broken until today ends", () => {
    expect(focusStats([at(14, 9, 25), at(15, 9, 25), at(16, 9, 25)], now).streak).toBe(3);
    const noSessionYetToday = focusStats([at(14, 9, 25), at(15, 9, 25)], now);
    expect(noSessionYetToday.streak).toBe(2);
    expect(noSessionYetToday.focusedToday).toBe(false);
    expect(focusStats([at(13, 9, 25), at(15, 9, 25)], now).streak).toBe(1);
    expect(focusStats([at(12, 9, 25)], now).streak).toBe(0);
  });
});

describe("saving sessions", () => {
  it("drops sessions older than 120 days and broken saved ones", () => {
    const old = { endedAt: now.getTime() - 121 * 86_400_000, minutes: 25, course: "" };
    expect(recordSession([old, at(15, 9, 25)], at(16, 9, 25))).toEqual([at(15, 9, 25), at(16, 9, 25)]);
    expect(sanitizeSessions([at(16, 9, 25), { endedAt: 1, minutes: -5, course: "" }, { minutes: 25 }])).toEqual([at(16, 9, 25)]);
  });
});
