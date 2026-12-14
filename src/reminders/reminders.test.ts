import { describe, expect, it } from "vitest";
import type { ReminderItem } from "./reminders";
import { DEFAULT_REMINDER_SETTINGS, dueReminders, isValidTopic, newNtfyTopic, reminderKey, reminderTitle, sanitizeReminderSettings, reminderMessage } from "./reminders";

const NOW = new Date(2026, 9, 12, 12, 0);
const hoursFromNow = (hours: number) => new Date(NOW.getTime() + hours * 60 * 60 * 1000);

function item(id: string, due: Date): ReminderItem {
  return { id, title: id, course: "MATH 231", due, label: "Assignment" };
}

describe("dueReminders", () => {
  const items = [item("in 30 hours", hoursFromNow(30)), item("in 20 hours", hoursFromNow(20)), item("in 40 minutes", hoursFromNow(0.67)), item("already due", hoursFromNow(-1))];

  it("sends the day-before reminder within 24 hours and the hour-before one within the hour", () => {
    const due = dueReminders(items, DEFAULT_REMINDER_SETTINGS, new Set(), NOW);
    expect(due.map((reminder) => `${reminder.item.id}:${reminder.timing}`)).toEqual(["in 40 minutes:hour", "in 20 hours:day"]);
  });

  it("never sends the same reminder twice", () => {
    const sent = new Set([reminderKey(items[1], "day")]);
    expect(dueReminders(items, DEFAULT_REMINDER_SETTINGS, sent, NOW).map((reminder) => reminder.item.id)).toEqual(["in 40 minutes"]);
  });

  it("sends a new reminder when the due date changes", () => {
    const sent = new Set([reminderKey(items[1], "day")]);
    const moved = item("in 20 hours", hoursFromNow(22));
    expect(dueReminders([moved], DEFAULT_REMINDER_SETTINGS, sent, NOW)).toHaveLength(1);
  });

  it("respects turning either reminder off", () => {
    expect(dueReminders(items, { ...DEFAULT_REMINDER_SETTINGS, hourBefore: false }, new Set(), NOW).map((r) => r.timing)).toEqual(["day"]);
    expect(dueReminders(items, { ...DEFAULT_REMINDER_SETTINGS, dayBefore: false }, new Set(), NOW).map((r) => r.timing)).toEqual(["hour"]);
  });
});

describe("reminder text", () => {
  it("says what's due and when", () => {
    expect(reminderTitle({ key: "k", item: item("HW 11", hoursFromNow(20)), timing: "day" }, NOW)).toBe("Assignment due tomorrow: MATH 231 HW 11");
    // Due tonight: the day-before reminder says "today", not "tomorrow".
    expect(reminderTitle({ key: "k", item: item("HW 12", hoursFromNow(11)), timing: "day" }, NOW)).toBe("Assignment due today: MATH 231 HW 12");
    expect(reminderTitle({ key: "k", item: { ...item("Midterm 2", hoursFromNow(0.5)), label: "Exam", course: "" }, timing: "hour" })).toBe("Exam starts within the hour: Midterm 2");
  });
});

describe("settings", () => {
  it("makes long random private topics", () => {
    const topic = newNtfyTopic();
    expect(isValidTopic(topic)).toBe(true);
    expect(topic).not.toBe(newNtfyTopic());
  });

  it("only turns a destination on when it has a valid topic or address", () => {
    const settings = sanitizeReminderSettings({ phone: true, ntfyTopic: "short", email: true, emailAddress: "rlchen4@illinois.edu" });
    expect(settings.phone).toBe(false);
    expect(settings.email).toBe(true);
    expect(sanitizeReminderSettings({ email: true, emailAddress: "not an email" }).email).toBe(false);
  });
});

describe("reminderMessage in another timezone", () => {
  it("writes the time in the user's timezone, even on a server running UTC", () => {
    const item = { id: "a", title: "Lab report", course: "CHEM 203", due: new Date("2026-10-23T22:00:00Z"), label: "Assignment" };
    const message = reminderMessage({ key: "k", item, timing: "hour" }, new Date("2026-10-23T21:30:00Z"), "America/Chicago");
    expect(message).toContain("5:00 PM");
    expect(message).toContain("Friday");
  });
});
