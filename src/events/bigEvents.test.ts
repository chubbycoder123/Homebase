import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "../ics";
import type { SavedEvent } from "./bigEvents";
import { bigEventsFromCanvas, eventProblem, fromSaved, isSavedEvent, looksLikeBigEvent, upcomingEvents, pastEventProblem } from "./bigEvents";

const NOW = new Date(2026, 9, 12, 15, 0);

function calendarEvent(uid: string, summary: string, start: Date, allDay = false): CalendarEvent {
  return { uid, summary, start, allDay };
}

// Same shape as the real Canvas title splitter: "Title [course]".
const split = (summary: string) => {
  const match = /^(.*?)\s*\[(.+)\]$/.exec(summary);
  return match ? { title: match[1], course: match[2] } : { title: summary, course: "" };
};

describe("finding big events in Canvas", () => {
  it("recognizes midterms, exams, and final exams and projects", () => {
    expect(looksLikeBigEvent("Midterm 2")).toBe(true);
    expect(looksLikeBigEvent("CHEM 202 Exam 1 review")).toBe(true);
    expect(looksLikeBigEvent("Final Project - Interview with a Woman")).toBe(true);
    expect(looksLikeBigEvent("HW 11 (11.1)")).toBe(false);
    expect(looksLikeBigEvent("Week Seven Quiz")).toBe(false);
    expect(looksLikeBigEvent("Finally done with lab")).toBe(false);
  });

  it("turns them into events with their class, and projects into deadlines", () => {
    const found = bigEventsFromCanvas(
      [
        calendarEvent("event-calendar-event-1", "Midterm Exam [MATH 231]", new Date(2026, 9, 20, 19, 0)),
        calendarEvent("event-assignment-2", "Final Project [LEAD 116]", new Date(2026, 9, 23), true),
        calendarEvent("event-assignment-3", "HW 12 [MATH 231]", new Date(2026, 9, 14)),
      ],
      split,
    );
    expect(found.map((event) => [event.title, event.course, event.kind, event.hasTime, event.fromCanvas])).toEqual([
      ["Midterm Exam", "MATH 231", "exam", true, true],
      ["Final Project", "LEAD 116", "deadline", false, true],
    ]);
  });
});

describe("upcomingEvents", () => {
  const event = (id: string, date: Date) => ({ id, title: id, date, hasTime: true, kind: "event" as const, course: "", fromCanvas: false });

  it("keeps today's events all day, drops past ones and hidden ones, soonest first", () => {
    const events = [event("next week", new Date(2026, 9, 19)), event("this morning", new Date(2026, 9, 12, 9, 0)), event("yesterday", new Date(2026, 9, 11, 20, 0)), event("hidden", new Date(2026, 9, 13))];
    expect(upcomingEvents(events, new Set(["hidden"]), NOW).map((e) => e.id)).toEqual(["this morning", "next week"]);
  });
});

describe("events you add", () => {
  const saved: SavedEvent = { id: "e1", title: "Career fair", day: "2026-10-21", time: "13:30", kind: "event", course: "" };

  it("come back with the right date and time", () => {
    const event = fromSaved(saved);
    expect(event.date).toEqual(new Date(2026, 9, 21, 13, 30));
    expect(event.hasTime).toBe(true);
    expect(fromSaved({ ...saved, time: "" }).hasTime).toBe(false);
  });

  it("need a name and a real date; the time is optional", () => {
    expect(eventProblem("  ", "2026-10-21", "")).toBe("Give the event a name.");
    expect(eventProblem("Career fair", "", "")).toBe("Pick the event's date.");
    expect(eventProblem("Career fair", "2026-02-31", "")).toBe("Pick the event's date.");
    expect(eventProblem("Career fair", "2026-10-21", "25:00")).toBe("That time doesn't look right.");
    expect(eventProblem("Career fair", "2026-10-21", "")).toBeNull();
  });

  it("can't be added for a day that has passed, since they'd never show", () => {
    expect(pastEventProblem("2026-10-19", new Date(2026, 9, 22, 13))).toContain("already passed");
    expect(pastEventProblem("2026-10-22", new Date(2026, 9, 22, 13))).toBeNull();
  });

  it("reject damaged saved data", () => {
    expect(isSavedEvent(saved)).toBe(true);
    expect(isSavedEvent({ ...saved, kind: "party" })).toBe(false);
    expect(isSavedEvent({ ...saved, day: "someday" })).toBe(false);
  });
});
