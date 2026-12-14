// Decides which reminders are due: one a day before and one an hour before each deadline.

export interface ReminderItem {
  id: string;
  title: string;
  course: string;
  due: Date;
  // What the item is, for the message ("Assignment", "Exam", ...).
  label: string;
  url?: string;
}

export type ReminderTiming = "day" | "hour";

export interface DueReminder {
  key: string;
  item: ReminderItem;
  timing: ReminderTiming;
}

export interface ReminderSettings {
  dayBefore: boolean;
  hourBefore: boolean;
  desktop: boolean;
  phone: boolean;
  ntfyTopic: string;
  email: boolean;
  emailAddress: string;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  dayBefore: true,
  hourBefore: true,
  desktop: true,
  phone: false,
  ntfyTopic: "",
  email: false,
  emailAddress: "",
};

const HOUR_MS = 60 * 60 * 1000;

// Changing an item's due date gives it fresh reminders.
export function reminderKey(item: ReminderItem, timing: ReminderTiming): string {
  return `${item.id}|${timing}|${item.due.getTime()}`;
}

// Reminders that are due now and haven't been sent. If the app wasn't open at the 24-hour mark,
// the day-before reminder is sent late rather than skipped; within the last hour only the
// hour-before reminder is sent.
export function dueReminders(items: ReminderItem[], settings: ReminderSettings, sentKeys: Set<string>, now: Date): DueReminder[] {
  const due: DueReminder[] = [];
  for (const item of items) {
    const timeLeft = item.due.getTime() - now.getTime();
    if (timeLeft <= 0) continue;
    const timing: ReminderTiming | null = timeLeft <= HOUR_MS ? (settings.hourBefore ? "hour" : null) : timeLeft <= 24 * HOUR_MS && settings.dayBefore ? "day" : null;
    if (timing) {
      const key = reminderKey(item, timing);
      if (!sentKeys.has(key)) {
        due.push({ key, item, timing });
      }
    }
  }
  return due.sort((a, b) => a.item.due.getTime() - b.item.due.getTime());
}

// Exams and events start; assignments and deadlines are due.
function verb(item: ReminderItem): string {
  return item.label === "Exam" || item.label === "Event" ? "starts" : "is due";
}

// The calendar day of a moment in a timezone, like "2026-10-23", for telling today from tomorrow.
function dayIn(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

// The day-before reminder says "today" for something due later today (like tonight at 11:59 PM).
export function reminderTitle({ item, timing }: DueReminder, now: Date = new Date(), timeZone?: string): string {
  const when = timing === "hour" ? "within the hour" : dayIn(item.due, timeZone) === dayIn(now, timeZone) ? "today" : "tomorrow";
  return `${item.label} ${verb(item).replace("is ", "")} ${when}: ${item.course ? `${item.course} ` : ""}${item.title}`;
}

// timeZone is set when the message is written somewhere other than the user's own computer (the
// cloud reminder worker runs on UTC time).
export function reminderMessage({ item }: DueReminder, now: Date, timeZone?: string): string {
  const minutes = Math.max(1, Math.round((item.due.getTime() - now.getTime()) / 60_000));
  const left = minutes < 60 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`;
  const at = item.due.toLocaleString("en-US", { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone });
  return `${item.title}${item.course ? ` (${item.course})` : ""} ${verb(item)} ${at}, in about ${left}.`;
}

// A private topic name is the only thing protecting ntfy notifications, so it should be long and random.
export function newNtfyTopic(random: () => number = Math.random): string {
  const letters = "abcdefghijkmnpqrstuvwxyz23456789";
  return `coursework-${Array.from({ length: 18 }, () => letters[Math.floor(random() * letters.length)]).join("")}`;
}

export function isValidTopic(topic: string): boolean {
  return /^[A-Za-z0-9_-]{12,64}$/.test(topic);
}

export function isValidEmail(address: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address.trim());
}

export function sanitizeReminderSettings(raw: unknown): ReminderSettings {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const flag = (key: keyof ReminderSettings) => (typeof source[key] === "boolean" ? (source[key] as boolean) : (DEFAULT_REMINDER_SETTINGS[key] as boolean));
  const topic = typeof source.ntfyTopic === "string" && isValidTopic(source.ntfyTopic) ? source.ntfyTopic : "";
  const address = typeof source.emailAddress === "string" && isValidEmail(source.emailAddress) ? source.emailAddress.trim() : "";
  return {
    dayBefore: flag("dayBefore"),
    hourBefore: flag("hourBefore"),
    desktop: flag("desktop"),
    phone: flag("phone") && topic !== "",
    ntfyTopic: topic,
    email: flag("email") && address !== "",
    emailAddress: address,
  };
}
