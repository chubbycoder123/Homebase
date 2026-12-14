// Big events: exams, career fairs, club functions, and other important dates. Some are found
// in the Canvas feed by their titles; the rest the user adds.

import type { CalendarEvent } from "../ics";

export const EVENT_KINDS = [
  { id: "exam", label: "Exam" },
  { id: "event", label: "Event" },
  { id: "deadline", label: "Deadline" },
] as const;
export type EventKind = (typeof EVENT_KINDS)[number]["id"];

export interface BigEvent {
  id: string;
  title: string;
  date: Date;
  // False when only the day is known.
  hasTime: boolean;
  kind: EventKind;
  course: string;
  fromCanvas: boolean;
}

// How events the user adds are saved: dates as text so they survive JSON.
export interface SavedEvent {
  id: string;
  title: string;
  day: string; // YYYY-MM-DD
  time: string; // HH:MM, or "" for no time
  kind: EventKind;
  course: string;
}

export const MAX_EVENT_TITLE_LENGTH = 100;

// Titles that mark an exam or another big graded event.
const BIG_EVENT_TITLE = /\b(midterms?|exams?|final (?:exam|project)s?)\b/i;

export function looksLikeBigEvent(title: string): boolean {
  return BIG_EVENT_TITLE.test(title);
}

// Finds exams and similar events among everything in the Canvas feed, including calendar
// events that aren't assignments. splitTitle separates a title from its readable course name.
export function bigEventsFromCanvas(events: CalendarEvent[], splitTitle: (summary: string) => { title: string; course: string }): BigEvent[] {
  return events
    .map((event) => ({ event, ...splitTitle(event.summary) }))
    .filter(({ title }) => looksLikeBigEvent(title))
    .map(({ event, title, course }) => ({
      id: `canvas:${event.uid}`,
      title,
      date: event.start,
      hasTime: !event.allDay,
      kind: /\bproject/i.test(title) ? "deadline" : "exam",
      course,
      fromCanvas: true,
    }));
}

export function fromSaved(saved: SavedEvent): BigEvent {
  const [year, month, day] = saved.day.split("-").map(Number);
  const [hour, minute] = saved.time ? saved.time.split(":").map(Number) : [23, 59];
  return {
    id: saved.id,
    title: saved.title,
    date: new Date(year, month - 1, day, hour, minute),
    hasTime: saved.time !== "",
    kind: saved.kind,
    course: saved.course,
    fromCanvas: false,
  };
}

// Events from today on, soonest first. An event stays listed for its whole day.
export function upcomingEvents(events: BigEvent[], hiddenIds: Set<string>, now: Date): BigEvent[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return events.filter((event) => !hiddenIds.has(event.id) && event.date.getTime() >= startOfToday).sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function eventProblem(title: string, day: string, time: string): string | null {
  if (!title.trim()) {
    return "Give the event a name.";
  }
  if (title.trim().length > MAX_EVENT_TITLE_LENGTH) {
    return `Keep the name under ${MAX_EVENT_TITLE_LENGTH} characters.`;
  }
  const dayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const date = dayMatch ? new Date(Number(dayMatch[1]), Number(dayMatch[2]) - 1, Number(dayMatch[3])) : null;
  if (!dayMatch || !date || date.getDate() !== Number(dayMatch[3])) {
    return "Pick the event's date.";
  }
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return "That time doesn't look right.";
  }
  return null;
}

// For the Add event form: a past day is never shown, so adding one would look like nothing happened.
// (Saved events that pass are kept, just not shown.)
export function pastEventProblem(day: string, now: Date): string | null {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date) < new Date(now.getFullYear(), now.getMonth(), now.getDate())
    ? "That day has already passed. Big events shows what's coming up."
    : null;
}

export function isSavedEvent(value: unknown): value is SavedEvent {
  const event = value as Partial<SavedEvent> | null;
  return (
    typeof event?.id === "string" &&
    typeof event.title === "string" &&
    typeof event.day === "string" &&
    typeof event.time === "string" &&
    typeof event.course === "string" &&
    EVENT_KINDS.some((kind) => kind.id === event.kind) &&
    eventProblem(event.title, event.day, event.time) === null
  );
}
