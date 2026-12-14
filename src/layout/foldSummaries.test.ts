import { describe, expect, it } from "vitest";
import { dayKey } from "../daily/daily";
import type { BigEvent } from "../events/bigEvents";
import type { ClassTime } from "../schedule/schedule";
import type { StudyPlan } from "../study/plan";
import { blockedSummary, dailySummary, eventsSummary, scheduleSummary, statsSummary } from "./foldSummaries";

// A Tuesday.
const NOW = new Date(2026, 9, 27, 9, 0);
const lecture: ClassTime = { id: "c1", course: "CS 124", kind: "Lecture", days: [2, 4], start: "14:00", end: "15:15", room: "", endsOn: "" };
const lab: ClassTime = { ...lecture, id: "c2", days: [1] };
const event = (title: string, day: number): BigEvent => ({ id: title, title, date: new Date(2026, 9, day), hasTime: false, kind: "exam", course: "", fromCanvas: false });

describe("folded section summaries", () => {
  it("says how many daily tasks are left and how many classes are today", () => {
    const tasks = [{ id: "a", text: "Review notes" }, { id: "b", text: "Gym" }];
    // Check-offs from yesterday don't count.
    expect(dailySummary({ tasks, doneDate: "2026-10-26", doneIds: ["a"] }, [], NOW)).toBe("2 of 2 left today");
    expect(dailySummary({ tasks, doneDate: dayKey(NOW), doneIds: ["a"] }, [], NOW)).toBe("1 of 2 left today");
    expect(dailySummary({ tasks, doneDate: dayKey(NOW), doneIds: ["a", "b"] }, [lecture, lab], NOW)).toBe("All 2 done today · 1 class today");
    expect(dailySummary({ tasks: [], doneDate: "", doneIds: [] }, [], NOW)).toBe("No daily tasks yet");
  });

  // Found by the fresh-eyes test (2026-11-13): "All done" while today's study session was unchecked.
  it("counts today's study-plan session as a task", () => {
    const tasks = [{ id: "a", text: "Gym" }];
    const plan: StudyPlan = { id: "p", eventId: "e", examTitle: "Midterm", course: "CHEM 102", examDay: "2026-10-30", deckNames: [], cardCount: 0, days: [dayKey(NOW)], doneDays: [] };
    const allTasksDone = { tasks, doneDate: dayKey(NOW), doneIds: ["a"] };
    expect(dailySummary(allTasksDone, [], NOW, [plan])).toBe("1 of 2 left today");
    expect(dailySummary(allTasksDone, [], NOW, [{ ...plan, doneDays: [dayKey(NOW)] }])).toBe("All 2 done today");
    expect(dailySummary({ tasks: [], doneDate: "", doneIds: [] }, [], NOW, [plan])).toBe("1 of 1 left today");
  });

  it("names the next big event, whatever order they come in", () => {
    expect(eventsSummary([])).toBe("Nothing coming up");
    const summary = eventsSummary([event("Final", 30), event("Midterm", 28)]);
    expect(summary).toMatch(/^2 coming up · next: Midterm, /);
  });

  it("counts classes, focus time, and blocked sites", () => {
    expect(scheduleSummary([], NOW)).toBe("No classes added yet");
    expect(scheduleSummary([lecture, lab], NOW)).toBe("2 classes · 1 today");
    expect(statsSummary({ todayMinutes: 0, weekMinutes: 0, byCourse: [], streak: 0, focusedToday: false })).toBe("No focus time yet today");
    expect(statsSummary({ todayMinutes: 50, weekMinutes: 50, byCourse: [], streak: 3, focusedToday: true })).toBe("50 min today · 3-day streak");
    expect(blockedSummary({ enabled: true, sites: ["youtube.com"], updatedAt: 0 })).toBe("1 site blocked during focus");
    expect(blockedSummary({ enabled: false, sites: ["a.com", "b.com"], updatedAt: 0 })).toBe("2 sites · blocking is off");
    expect(blockedSummary({ enabled: true, sites: [], updatedAt: 0 })).toBe("No sites yet");
  });
});
