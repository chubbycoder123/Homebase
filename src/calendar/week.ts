// Laying out assignments and big events on a Monday-to-Sunday week.

import type { Assignment } from "../assignments";
import type { BigEvent } from "../events/bigEvents";

export interface CalendarDay {
  day: Date; // midnight
  assignments: Assignment[];
  events: BigEvent[];
}

// Midnight on the Monday of the week `offset` weeks from the one containing `date`.
export function weekStart(date: Date, offset = 0): Date {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday + offset * 7);
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// The 7 days starting at `start`, each with what's due or happening that day, earliest first.
export function weekDays(start: Date, assignments: Assignment[], events: BigEvent[]): CalendarDay[] {
  return Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    return {
      day,
      assignments: assignments.filter((assignment) => sameDay(assignment.due, day)).sort((a, b) => a.due.getTime() - b.due.getTime()),
      events: events.filter((event) => sameDay(event.date, day)).sort((a, b) => a.date.getTime() - b.date.getTime()),
    };
  });
}

const monthDay = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

// "Oct 19 – 25", or "Oct 26 – Nov 1" when the week spans two months.
export function weekLabel(start: Date): string {
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return start.getMonth() === end.getMonth() ? `${monthDay.format(start)} – ${end.getDate()}` : `${monthDay.format(start)} – ${monthDay.format(end)}`;
}
