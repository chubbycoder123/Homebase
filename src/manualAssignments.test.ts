import { describe, expect, it } from "vitest";
import type { ManualAssignment } from "./manualAssignments";
import { tooOldProblem } from "./manualAssignments";
import { expandManual, hideFarWeeks, isManualId, isRepeatingId, manualIdOf, manualProblem, sanitizeManualAssignments, weeksAfter } from "./manualAssignments";

const owl: ManualAssignment = { id: "a1", title: "OWL Chapter 5 homework", course: "CHEM 202", day: "2026-10-23", time: "", url: "", repeatUntil: "" };

describe("expandManual", () => {
  it("is due at 11:59 PM when no time is given, like Canvas date-only assignments", () => {
    const [assignment] = expandManual(owl);
    expect(assignment.due).toEqual(new Date(2026, 9, 23, 23, 59));
    expect(assignment.allDay).toBe(true);
    expect(assignment.url).toBeUndefined();
    expect(isManualId(assignment.id)).toBe(true);
    expect(isRepeatingId(assignment.id)).toBe(false);
  });

  it("uses the time and link when given", () => {
    const [assignment] = expandManual({ ...owl, time: "17:00", url: "https://owl.cengage.com" });
    expect(assignment.due).toEqual(new Date(2026, 9, 23, 17, 0));
    expect(assignment.allDay).toBe(false);
    expect(assignment.url).toBe("https://owl.cengage.com");
  });

  it("repeats every week through the end date, each week with its own id", () => {
    const weeks = expandManual({ ...owl, time: "17:00", repeatUntil: "2026-11-13" });
    expect(weeks.map((a) => a.due)).toEqual([
      new Date(2026, 9, 23, 17, 0),
      new Date(2026, 9, 30, 17, 0),
      new Date(2026, 10, 6, 17, 0),
      new Date(2026, 10, 13, 17, 0),
    ]);
    expect(new Set(weeks.map((a) => a.id)).size).toBe(4);
    expect(weeks.every((a) => isRepeatingId(a.id) && manualIdOf(a.id) === "a1")).toBe(true);
  });

  it("keeps the same time of day across the daylight saving change", () => {
    const weeks = expandManual({ ...owl, day: "2026-10-30", time: "09:00", repeatUntil: "2026-11-06" });
    expect(weeks.map((a) => a.due.getHours())).toEqual([9, 9]);
  });
});

describe("manualProblem", () => {
  it("needs a name and a real date; time and link are optional but must be valid", () => {
    expect(manualProblem("  ", "2026-10-23", "", "")).toBe("Give the assignment a name.");
    expect(manualProblem("OWL 5", "", "", "")).toBe("Pick the due date.");
    expect(manualProblem("OWL 5", "2026-02-30", "", "")).toBe("Pick the due date.");
    expect(manualProblem("OWL 5", "2026-10-23", "24:00", "")).toBe("That time doesn't look right.");
    expect(manualProblem("OWL 5", "2026-10-23", "", "javascript:alert(1)")).toContain("web address");
    expect(manualProblem("OWL 5", "2026-10-23", "09:30", "https://owl.cengage.com/ch5")).toBeNull();
  });

  it("needs a repeat end date on or after the first due date, within a year", () => {
    expect(manualProblem("OWL", "2026-10-23", "", "", "2026-10-16")).toContain("stops repeating");
    expect(manualProblem("OWL", "2026-10-23", "", "", "2028-01-01")).toContain("up to a year");
    expect(manualProblem("OWL", "2026-10-23", "", "", "2026-12-11")).toBeNull();
  });
});

describe("sanitizeManualAssignments", () => {
  it("keeps valid saved assignments and drops broken ones", () => {
    expect(sanitizeManualAssignments([owl, { ...owl, id: "b", day: "someday" }, { id: "c" }, null])).toEqual([owl]);
    expect(sanitizeManualAssignments("nope")).toEqual([]);
  });

  it("loads assignments saved before repeats existed", () => {
    const { repeatUntil: _old, ...saved } = owl;
    expect(sanitizeManualAssignments([saved])).toEqual([owl]);
  });
});

describe("weeksAfter", () => {
  it("suggests an end date a number of weeks out", () => {
    expect(weeksAfter("2026-10-23", 7)).toBe("2026-12-11");
    expect(weeksAfter("", 7)).toBe("");
  });
});

describe("hideFarWeeks", () => {
  it("keeps this week's copies and only the next far-off one", () => {
    const weeks = expandManual({ ...owl, repeatUntil: "2026-12-11" }); // Oct 23 … Dec 11
    const shown = hideFarWeeks(weeks, new Date(2026, 9, 20));
    expect(shown.map((a) => a.due.getDate())).toEqual([23, 30]);
    const single = expandManual({ ...owl, day: "2027-03-01" });
    expect(hideFarWeeks(single, new Date(2026, 9, 20))).toEqual(single);
  });
});

describe("tooOldProblem", () => {
  it("rejects work due more than a week ago, which would never be listed", () => {
    const now = new Date(2026, 9, 22, 13);
    expect(tooOldProblem("2026-10-12", "", now)).toContain("more than a week ago");
    expect(tooOldProblem("2026-10-16", "", now)).toBeNull();
    // A weekly assignment that started long ago but still has weeks ahead is fine.
    expect(tooOldProblem("2026-09-01", "2026-12-01", now)).toBeNull();
  });
});
