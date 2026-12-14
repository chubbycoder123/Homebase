// The weekly class schedule: lectures, labs, discussions, and office hours that repeat every week.

export const CLASS_KINDS = ["Lecture", "Lab", "Discussion", "Office hours", "Other"] as const;
export type ClassKind = (typeof CLASS_KINDS)[number];

// Monday first, the way a school week reads. Numbers are Date.getDay() (0 = Sunday).
export const WEEKDAYS = [
  { day: 1, short: "Mon" },
  { day: 2, short: "Tue" },
  { day: 3, short: "Wed" },
  { day: 4, short: "Thu" },
  { day: 5, short: "Fri" },
  { day: 6, short: "Sat" },
  { day: 0, short: "Sun" },
];

export interface ClassTime {
  id: string;
  course: string;
  kind: ClassKind;
  days: number[];
  start: string; // HH:MM
  end: string; // HH:MM
  room: string; // "" for none
  endsOn: string; // YYYY-MM-DD, the last day it meets, or "" for no end
}

export const MAX_COURSE_LENGTH = 30;
export const MAX_ROOM_LENGTH = 60;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDay(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getDate() === Number(match[3]) ? date : null;
}

// A guess at the last day of classes, used to fill in "Ends on": early December in the fall,
// early May in the spring. It can be changed on the form.
export function defaultEndsOn(now: Date): string {
  const month = now.getMonth();
  return month >= 7 ? `${now.getFullYear()}-12-09` : `${now.getFullYear()}-05-06`;
}

export function classProblem(time: Omit<ClassTime, "id">, now: Date): string | null {
  if (!time.course.trim()) return "Pick or type the class.";
  if (time.course.trim().length > MAX_COURSE_LENGTH) return `Keep the class name under ${MAX_COURSE_LENGTH} characters.`;
  if (time.days.length === 0) return "Pick at least one day.";
  if (!TIME.test(time.start) || !TIME.test(time.end)) return "Pick a start and end time.";
  if (time.end <= time.start) return "The end time should be after the start time.";
  if (time.room.trim().length > MAX_ROOM_LENGTH) return `Keep the room under ${MAX_ROOM_LENGTH} characters.`;
  if (time.endsOn) {
    const last = parseDay(time.endsOn);
    if (!last) return "Pick a real date for Ends on, or leave it empty.";
    if (last < new Date(now.getFullYear(), now.getMonth(), now.getDate())) return "That Ends on date has already passed.";
  }
  return null;
}

// The class times that meet on a day, earliest first.
export function classesOn(times: ClassTime[], date: Date): ClassTime[] {
  const day = dayKey(date);
  return times.filter((time) => time.days.includes(date.getDay()) && (!time.endsOn || day <= time.endsOn)).sort((a, b) => a.start.localeCompare(b.start));
}

// Which of today's classes to highlight: the one happening now, or else the next one today.
export function nowOrNextIndex(today: ClassTime[], now: Date): number {
  const minute = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const current = today.findIndex((time) => time.start <= minute && minute < time.end);
  return current >= 0 ? current : today.findIndex((time) => time.start > minute);
}

// "10:00 AM" for "10:00", in the user's own clock style.
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
export function formatTime(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return timeFormat.format(new Date(2000, 0, 1, hour, minute));
}

// "Mon/Wed/Fri"
export function daysLabel(days: number[]): string {
  return WEEKDAYS.filter(({ day }) => days.includes(day))
    .map(({ short }) => short)
    .join("/");
}

export function sanitizeClassTimes(raw: unknown): ClassTime[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): ClassTime[] => {
    const time = item as Partial<ClassTime> | null;
    if (
      typeof time?.id !== "string" ||
      typeof time.course !== "string" ||
      !CLASS_KINDS.includes(time.kind as ClassKind) ||
      !Array.isArray(time.days) ||
      typeof time.start !== "string" ||
      typeof time.end !== "string" ||
      typeof time.room !== "string" ||
      typeof time.endsOn !== "string"
    ) {
      return [];
    }
    const days = [...new Set(time.days.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6))];
    const clean: ClassTime = { ...(time as ClassTime), days };
    // Saved times whose "Ends on" has passed are kept (they just stop showing).
    return classProblem(clean, new Date(2000, 0, 1)) === null ? [clean] : [];
  });
}
