import { describe, expect, it } from "vitest";
import type { Assignment, AssignmentGroups } from "../assignments";
import type { BigEvent } from "../events/bigEvents";
import { todaySummary } from "./today";

const now = new Date(2026, 9, 16, 10, 0); // Fri Oct 16, 10 AM
const assignment = (id: string, due: Date): Assignment => ({ id, title: id, course: "CHEM 202", due, allDay: false });
const groups = (overdue: Assignment[], nextSevenDays: Assignment[]): AssignmentGroups => ({ overdue, nextSevenDays, later: [], completedUpcoming: [] });
const event = (title: string, kind: BigEvent["kind"], date: Date): BigEvent => ({ id: title, title, date, hasTime: false, kind, course: "CHEM 202", fromCanvas: false });

describe("todaySummary", () => {
  it("counts overdue work, work due today, the next exam, and new important emails", () => {
    const todo = groups([assignment("late", new Date(2026, 9, 14))], [assignment("a", new Date(2026, 9, 16, 23, 59)), assignment("b", new Date(2026, 9, 16, 17)), assignment("c", new Date(2026, 9, 18))]);
    const events = [event("Party", "event", new Date(2026, 9, 25)), event("Midterm", "exam", new Date(2026, 9, 21))];
    expect(todaySummary(todo, events, 3, now).map((part) => part.text)).toEqual(["1 overdue", "2 due today", "CHEM 202 Midterm in 5 days", "3 new important emails"]);
  });

  it("says when nothing is due and leaves out email when it isn't connected", () => {
    const parts = todaySummary(groups([], [assignment("c", new Date(2026, 9, 18))]), [], null, now);
    expect(parts).toEqual([{ text: "Nothing due today", target: null, tone: "good" }]);
  });

  it("only mentions exams two weeks out, and other events when they're within 3 days", () => {
    const far = [event("Final", "exam", new Date(2026, 10, 20)), event("Career fair", "event", new Date(2026, 9, 22))];
    expect(todaySummary(groups([], []), far, 0, now).map((part) => part.text)).toEqual(["Nothing due today"]);
    const close = [event("Career fair", "event", new Date(2026, 9, 17))];
    expect(todaySummary(groups([], []), close, 0, now).map((part) => part.text)).toContain("CHEM 202 Career fair tomorrow");
  });
});
