// Assignments the user adds themselves (like Cengage OWL homework), shown alongside the ones
// from Canvas. One can repeat every week until an end date, like "OWL homework, every Friday".

import type { Assignment } from "./assignments";

export interface ManualAssignment {
  id: string;
  title: string;
  course: string;
  day: string; // YYYY-MM-DD, the first (or only) due date
  time: string; // HH:MM, or "" for "by the end of the day"
  url: string; // optional link, "" for none
  repeatUntil: string; // YYYY-MM-DD of the last week it repeats, or "" for no repeat
}

export const MAX_TITLE_LENGTH = 120;
export const MAX_COURSE_LENGTH = 30;
// A weekly assignment can repeat for up to a year.
export const MAX_REPEAT_DAYS = 366;
// Kept apart from Canvas ids ("event-assignment-…").
const ID_PREFIX = "manual:";
// Each week of a repeating assignment gets its own id ("manual:abc@2026-10-23"), so checking off
// one week leaves the others.
const WEEK_SEPARATOR = "@";

export function isManualId(id: string): boolean {
  return id.startsWith(ID_PREFIX);
}

export function isRepeatingId(id: string): boolean {
  return isManualId(id) && id.includes(WEEK_SEPARATOR);
}

// The saved assignment an id (of any week) belongs to.
export function manualIdOf(assignmentId: string): string {
  return assignmentId.slice(ID_PREFIX.length).split(WEEK_SEPARATOR)[0];
}

function parseDay(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getDate() === Number(match[3]) ? date : null;
}

function formatDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The day `weeks` weeks after `day` (YYYY-MM-DD), used to suggest an end date.
export function weeksAfter(day: string, weeks: number): string {
  const date = parseDay(day);
  if (!date) return "";
  date.setDate(date.getDate() + weeks * 7);
  return formatDay(date);
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

// The assignments to list: one, or one per week for a repeating assignment.
export function expandManual(manual: ManualAssignment): Assignment[] {
  const [hour, minute] = manual.time ? manual.time.split(":").map(Number) : [23, 59];
  const first = parseDay(manual.day);
  if (!first) return [];
  const last = parseDay(manual.repeatUntil);
  const days: Date[] = [];
  for (let date = new Date(first); days.length === 0 || (last && date <= last); date.setDate(date.getDate() + 7)) {
    days.push(new Date(date));
  }
  return days.map((date) => ({
    id: last ? `${ID_PREFIX}${manual.id}${WEEK_SEPARATOR}${formatDay(date)}` : `${ID_PREFIX}${manual.id}`,
    title: manual.title,
    course: manual.course,
    due: new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute),
    allDay: manual.time === "",
    url: manual.url || undefined,
  }));
}

export function manualProblem(title: string, day: string, time: string, url: string, repeatUntil = ""): string | null {
  if (!title.trim()) {
    return "Give the assignment a name.";
  }
  if (title.trim().length > MAX_TITLE_LENGTH) {
    return `Keep the name under ${MAX_TITLE_LENGTH} characters.`;
  }
  const first = parseDay(day);
  if (!first) {
    return "Pick the due date.";
  }
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return "That time doesn't look right.";
  }
  if (url.trim()) {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("not a web link");
    } catch {
      return "The link should be a web address starting with https://.";
    }
  }
  if (repeatUntil) {
    const last = parseDay(repeatUntil);
    if (!last || last < first) {
      return "Pick when it stops repeating (on or after the first due date).";
    }
    if (daysBetween(first, last) > MAX_REPEAT_DAYS) {
      return "It can repeat for up to a year.";
    }
  }
  return null;
}

// For the Add assignment form: work due more than a week ago is never listed, so adding it would
// look like nothing happened. (Saved assignments that age past that are kept, just not shown.)
export function tooOldProblem(day: string, repeatUntil: string, now: Date): string | null {
  const last = parseDay(repeatUntil || day);
  if (!last) return null;
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  return last < weekAgo ? "That was more than a week ago, so it wouldn't show in your list. Pick a later date." : null;
}

export function sanitizeManualAssignments(raw: unknown): ManualAssignment[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): ManualAssignment[] => {
    const a = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    // Assignments saved before repeats existed have no repeatUntil.
    const repeatUntil = a.repeatUntil ?? "";
    const fields = [a.id, a.title, a.course, a.day, a.time, a.url, repeatUntil];
    if (!fields.every((field) => typeof field === "string")) return [];
    const manual = { ...a, repeatUntil } as unknown as ManualAssignment;
    return manualProblem(manual.title, manual.day, manual.time, manual.url, manual.repeatUntil) === null
      ? [
          {
            id: manual.id,
            title: manual.title.trim(),
            course: manual.course.trim().slice(0, MAX_COURSE_LENGTH),
            day: manual.day,
            time: manual.time,
            url: manual.url,
            repeatUntil: manual.repeatUntil,
          },
        ]
      : [];
  });
}

// Far-off weeks of a repeating assignment would fill the list with copies, so each one shows only
// the weeks due by a week from now, or its next week if that's later.
export function hideFarWeeks(assignments: Assignment[], now: Date): Assignment[] {
  const weekFromNow = now.getTime() + 7 * 86_400_000;
  const nextWeekShown = new Set<string>();
  return assignments.filter((assignment) => {
    if (!isRepeatingId(assignment.id) || assignment.due.getTime() <= weekFromNow) return true;
    const series = manualIdOf(assignment.id);
    if (nextWeekShown.has(series)) return false;
    nextWeekShown.add(series);
    return true;
  });
}
