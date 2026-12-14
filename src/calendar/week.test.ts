import { describe, expect, it } from "vitest";
import type { Assignment } from "../assignments";
import type { BigEvent } from "../events/bigEvents";
import { weekDays, weekStart } from "./week";

const assignment = (id: string, due: Date): Assignment => ({ id, title: id, course: "CHEM 202", due, allDay: false });

describe("weekStart", () => {
  it("finds the Monday of the week, including from a Sunday", () => {
    expect(weekStart(new Date(2026, 9, 16, 22))).toEqual(new Date(2026, 9, 12)); // Fri → Mon Oct 12
    expect(weekStart(new Date(2026, 9, 18))).toEqual(new Date(2026, 9, 12)); // Sun → same week
    expect(weekStart(new Date(2026, 9, 19))).toEqual(new Date(2026, 9, 19)); // Mon
    expect(weekStart(new Date(2026, 9, 16), 1)).toEqual(new Date(2026, 9, 19));
    expect(weekStart(new Date(2026, 9, 16), -1)).toEqual(new Date(2026, 9, 5));
  });
});

describe("weekDays", () => {
  it("puts each assignment and event on its day, earliest first", () => {
    const exam: BigEvent = { id: "e", title: "Midterm", date: new Date(2026, 9, 21, 19), hasTime: true, kind: "exam", course: "CHEM 202", fromCanvas: false };
    const days = weekDays(new Date(2026, 9, 19), [assignment("late", new Date(2026, 9, 21, 23, 59)), assignment("early", new Date(2026, 9, 21, 9)), assignment("next week", new Date(2026, 9, 26))], [exam]);
    expect(days).toHaveLength(7);
    expect(days[2].day).toEqual(new Date(2026, 9, 21));
    expect(days[2].assignments.map((a) => a.id)).toEqual(["early", "late"]);
    expect(days[2].events).toEqual([exam]);
    expect(days.flatMap((day) => day.assignments)).toHaveLength(2);
  });
});
