import { describe, expect, it } from "vitest";
import type { Assignment } from "./assignments";
import { courseLabel, directAssignmentLink, groupAssignments, groupByCourse, toAssignments } from "./assignments";
import type { CalendarEvent } from "./ics";

const NOW = new Date(2026, 9, 6, 12, 0);

function event(uid: string, summary: string, start: Date): CalendarEvent {
  return { uid, summary, start, allDay: false };
}

function assignment(id: string, due: Date): Assignment {
  return { id, title: id, course: "MATH 231", due, allDay: false };
}

describe("courseLabel", () => {
  it("turns Canvas course codes into readable names", () => {
    expect(courseLabel("math_231_120268_260836")).toBe("MATH 231");
    expect(courseLabel("FA26 LAS 122")).toBe("LAS 122");
    expect(courseLabel("vcstud_cc_open_249979")).toBe("VCSTUD");
    expect(courseLabel("citl_citl_open_260025")).toBe("CITL");
  });
});

describe("toAssignments", () => {
  it("keeps assignments, drops lectures and office hours, and splits out the course", () => {
    const result = toAssignments([
      event("event-assignment-1", "HW 9 (8.2) [math_231_120268_260836]", NOW),
      event("event-assignment-override-2", "Prelab 5 [chem_203_120268_265053]", NOW),
      event("event-calendar-event-3", "Dr. Huang Zoom Office Hours [chem_202_120268_265938]", NOW),
    ]);
    expect(result.map((a) => [a.title, a.course])).toEqual([
      ["HW 9 (8.2)", "MATH 231"],
      ["Prelab 5", "CHEM 203"],
    ]);
  });

  it("drops Canvas section details from titles but keeps other parentheses", () => {
    const [prelab, discussion] = toAssignments([
      event("event-assignment-override-4", "Prelab 5: Heats of Formation (CHEM 203 AB5 Fall 2026 CRN38843) [chem_203_120268_265053]", NOW),
      event("event-assignment-5", "Week 6 Discussion Problems (9/29/26, 10/01/26) [chem_202_120268_265938]", NOW),
    ]);
    expect(prelab.title).toBe("Prelab 5: Heats of Formation");
    expect(discussion.title).toBe("Week 6 Discussion Problems (9/29/26, 10/01/26)");
  });

  // Ryan, 2026-11-19: clicking an assignment should open it, not the Canvas calendar.
  it("links straight to the assignment instead of the calendar, and leaves other links alone", () => {
    const calendar = "https://canvas.illinois.edu/calendar?include_contexts=course_61234&month=11&year=2026#assignment_998877";
    const [homework] = toAssignments([{ ...event("event-assignment-998877", "HW 9 [math_231_120268_260836]", NOW), url: calendar }]);
    expect(homework.url).toBe("https://canvas.illinois.edu/courses/61234/assignments/998877");
    expect(directAssignmentLink("https://canvas.illinois.edu/courses/1/assignments/2")).toBe("https://canvas.illinois.edu/courses/1/assignments/2");
    expect(directAssignmentLink("https://canvas.illinois.edu/calendar?include_contexts=user_5#assignment_9")).toBe("https://canvas.illinois.edu/calendar?include_contexts=user_5#assignment_9");
    expect(directAssignmentLink("http://canvas.illinois.edu/calendar?include_contexts=course_1#assignment_2")).toBe("http://canvas.illinois.edu/calendar?include_contexts=course_1#assignment_2");
    expect(directAssignmentLink("not a link")).toBe("not a link");
    expect(directAssignmentLink(undefined)).toBeUndefined();
  });
});

describe("groupByCourse", () => {
  it("puts classes in alphabetical order, each soonest first, keeping urgency", () => {
    const math = (id: string, due: Date) => ({ ...assignment(id, due), course: "MATH 231" });
    const chem = (id: string, due: Date) => ({ ...assignment(id, due), course: "CHEM 202" });
    const other = { ...assignment("club", new Date(2026, 9, 9)), course: "" };
    const result = groupByCourse({
      overdue: [math("math-late", new Date(2026, 9, 3))],
      nextSevenDays: [chem("chem-soon", new Date(2026, 9, 8)), other, math("math-soon", new Date(2026, 9, 7))],
      later: [chem("chem-later", new Date(2026, 10, 1))],
      completedUpcoming: [math("math-done", new Date(2026, 9, 9))],
    });
    expect(result.map((group) => [group.course, group.items.map(({ assignment, urgency }) => `${assignment.id}:${urgency}`)])).toEqual([
      ["CHEM 202", ["chem-soon:soon", "chem-later:later"]],
      ["MATH 231", ["math-late:overdue", "math-soon:soon"]],
      ["Other", ["club:soon"]],
    ]);
  });
});

describe("groupAssignments", () => {
  const overdue = assignment("overdue", new Date(2026, 9, 1));
  const doneAndPast = assignment("done-and-past", new Date(2026, 9, 2));
  const moreThanAWeekOverdue = assignment("more-than-a-week-overdue", new Date(2026, 8, 28));
  const tomorrow = assignment("tomorrow", new Date(2026, 9, 7));
  const nextMonth = assignment("next-month", new Date(2026, 10, 2));
  const doneUpcoming = assignment("done-upcoming", new Date(2026, 9, 8));

  const groups = groupAssignments(
    [nextMonth, tomorrow, doneUpcoming, overdue, doneAndPast, moreThanAWeekOverdue],
    new Set(["done-and-past", "done-upcoming"]),
    NOW,
  );

  it("shows past assignments only while they are not done and at most a week overdue", () => {
    expect(groups.overdue).toEqual([overdue]);
  });

  it("splits upcoming work into the next 7 days and later, soonest first", () => {
    expect(groups.nextSevenDays).toEqual([tomorrow]);
    expect(groups.later).toEqual([nextMonth]);
  });

  it("keeps upcoming work that's done out of the to-do sections", () => {
    expect(groups.completedUpcoming).toEqual([doneUpcoming]);
  });
});
