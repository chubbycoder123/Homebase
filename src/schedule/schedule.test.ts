import { describe, expect, it } from "vitest";
import type { ClassTime } from "./schedule";
import { classesOn, classProblem, daysLabel, defaultEndsOn, nowOrNextIndex, sanitizeClassTimes } from "./schedule";

const lecture: ClassTime = { id: "c1", course: "CHEM 202", kind: "Lecture", days: [1, 3, 5], start: "10:00", end: "10:50", room: "Noyes 100", endsOn: "2026-12-09" };
const lab: ClassTime = { id: "c2", course: "CHEM 203", kind: "Lab", days: [3], start: "08:00", end: "10:50", room: "", endsOn: "" };
const wednesday = new Date(2026, 9, 21, 9, 0); // Wed Oct 21

describe("classesOn", () => {
  it("lists a day's classes earliest first, and stops after Ends on", () => {
    expect(classesOn([lecture, lab], wednesday).map((c) => c.id)).toEqual(["c2", "c1"]);
    expect(classesOn([lecture, lab], new Date(2026, 9, 20))).toEqual([]); // Tuesday
    expect(classesOn([lecture], new Date(2026, 11, 9))).toHaveLength(1); // Wed Dec 9, the last day
    expect(classesOn([lecture], new Date(2026, 11, 11))).toHaveLength(0); // Fri Dec 11
  });
});

describe("nowOrNextIndex", () => {
  it("highlights the class happening now, or the next one today", () => {
    const today = classesOn([lecture, lab], wednesday);
    expect(nowOrNextIndex(today, new Date(2026, 9, 21, 9, 0))).toBe(0); // in lab
    expect(nowOrNextIndex(today, new Date(2026, 9, 21, 7, 0))).toBe(0); // lab is next
    expect(nowOrNextIndex(today, new Date(2026, 9, 21, 10, 55))).toBe(-1); // all done
  });
});

describe("classProblem", () => {
  const draft = { ...lecture };
  it("says what to fix", () => {
    expect(classProblem({ ...draft, course: " " }, wednesday)).toBe("Pick or type the class.");
    expect(classProblem({ ...draft, days: [] }, wednesday)).toBe("Pick at least one day.");
    expect(classProblem({ ...draft, end: "09:00" }, wednesday)).toBe("The end time should be after the start time.");
    expect(classProblem({ ...draft, start: "" }, wednesday)).toBe("Pick a start and end time.");
    expect(classProblem({ ...draft, endsOn: "2026-10-01" }, wednesday)).toBe("That Ends on date has already passed.");
    expect(classProblem({ ...draft, endsOn: "" }, wednesday)).toBeNull();
    expect(classProblem(draft, wednesday)).toBeNull();
  });
});

describe("saving and labels", () => {
  it("keeps valid saved times (even past ones) and drops broken ones", () => {
    const old = { ...lecture, id: "old", endsOn: "2025-12-10" };
    expect(sanitizeClassTimes([lecture, old, { ...lecture, kind: "Party" }, { ...lecture, days: [9, 3, 3] }, null])).toEqual([lecture, old, { ...lecture, days: [3] }]);
  });

  it("reads days Monday first and guesses the semester's end", () => {
    expect(daysLabel([5, 1, 3])).toBe("Mon/Wed/Fri");
    expect(daysLabel([0, 6])).toBe("Sat/Sun");
    expect(defaultEndsOn(new Date(2026, 9, 21))).toBe("2026-12-09");
    expect(defaultEndsOn(new Date(2027, 1, 1))).toBe("2027-05-06");
  });
});
