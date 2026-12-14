import { describe, expect, it } from "vitest";
import type { Assignment } from "./assignments";
import { dayLoads, formatMinutes, sanitizeEstimates } from "./estimates";

const now = new Date(2026, 9, 16, 10, 0); // Fri Oct 16, 10 AM
const assignment = (id: string, due: Date): Assignment => ({ id, title: id, course: "CHEM 202", due, allDay: false });

describe("dayLoads", () => {
  it("adds up estimated unfinished work per day and counts what has no estimate", () => {
    const assignments = [
      assignment("a", new Date(2026, 9, 17, 23, 59)),
      assignment("b", new Date(2026, 9, 17, 17)),
      assignment("c", new Date(2026, 9, 17, 12)),
      assignment("done", new Date(2026, 9, 17, 9)),
      assignment("past", new Date(2026, 9, 16, 9)),
      assignment("far", new Date(2026, 9, 30)),
    ];
    const loads = dayLoads(assignments, { a: 180, b: 120, done: 60, past: 60, far: 60 }, new Set(["done"]), now);
    expect(loads).toHaveLength(7);
    expect(loads[0]).toEqual({ day: new Date(2026, 9, 16), minutes: 0, unestimated: 0 });
    expect(loads[1]).toEqual({ day: new Date(2026, 9, 17), minutes: 300, unestimated: 1 });
  });
});

describe("estimates storage", () => {
  it("keeps only the offered amounts", () => {
    expect(sanitizeEstimates({ a: 60, b: 7, c: "60", d: 240 })).toEqual({ a: 60, d: 240 });
    expect(sanitizeEstimates([60])).toEqual({});
  });

  it("formats minutes like 1h 30m", () => {
    expect([15, 60, 90, 240].map(formatMinutes)).toEqual(["15m", "1h", "1h 30m", "4h"]);
  });
});
