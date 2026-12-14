// The one-line "where things stand" summary at the top of the Assignments tab.

import type { AssignmentGroups } from "../assignments";
import type { BigEvent } from "../events/bigEvents";
import { relativeDay } from "../format";

// Where clicking a part of the summary takes you.
export type SummaryTarget = "overdue" | "soon" | "events" | "email";

export interface SummaryPart {
  text: string;
  target: SummaryTarget | null;
  tone: "alert" | "warn" | "normal" | "good";
}

// An exam shows up this far ahead; other big events only when they're close.
const EXAM_DAYS_AHEAD = 14;
const EVENT_DAYS_AHEAD = 3;

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function daysUntil(date: Date, now: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(date) - start(now)) / 86_400_000);
}

// newImportantEmails is null when email isn't connected, so nothing is said about it.
export function todaySummary(todo: AssignmentGroups, events: BigEvent[], newImportantEmails: number | null, now: Date): SummaryPart[] {
  const parts: SummaryPart[] = [];
  if (todo.overdue.length > 0) {
    parts.push({ text: `${todo.overdue.length} overdue`, target: "overdue", tone: "alert" });
  }
  const dueToday = todo.nextSevenDays.filter((assignment) => isSameDay(assignment.due, now)).length;
  parts.push(
    dueToday > 0
      ? { text: `${dueToday} due today`, target: "soon", tone: "warn" }
      : { text: todo.overdue.length > 0 ? "Nothing else due today" : "Nothing due today", target: null, tone: "good" },
  );

  const sorted = [...events].filter((event) => daysUntil(event.date, now) >= 0).sort((a, b) => a.date.getTime() - b.date.getTime());
  const next =
    sorted.find((event) => event.kind === "exam" && daysUntil(event.date, now) <= EXAM_DAYS_AHEAD) ??
    sorted.find((event) => daysUntil(event.date, now) <= EVENT_DAYS_AHEAD);
  if (next) {
    const name = next.course && !next.title.includes(next.course) ? `${next.course} ${next.title}` : next.title;
    parts.push({ text: `${name} ${relativeDay(next.date, now)}`, target: "events", tone: daysUntil(next.date, now) <= 3 ? "warn" : "normal" });
  }

  if (newImportantEmails !== null && newImportantEmails > 0) {
    const plural = newImportantEmails === 1 ? "" : "s";
    parts.push({ text: `${newImportantEmails} new important email${plural}`, target: "email", tone: "normal" });
  }
  return parts;
}
