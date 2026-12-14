// The parts of the cloud reminder worker that don't depend on Cloudflare: checking what the app
// syncs, combining it with the Canvas feed, and deciding which reminders to send.

import type { Assignment } from "../../src/assignments";
import type { HealthEvent } from "../../src/health/log";
import { cleanMessage, sanitizeHealthLog } from "../../src/health/log";
import type { ReminderItem, ReminderSettings } from "../../src/reminders/reminders";
import { isValidEmail, isValidTopic } from "../../src/reminders/reminders";

// What the app sends whenever its reminder list changes (and every so often while it's open).
export interface SyncPayload {
  version: 1;
  syncedAt: number;
  // The user's timezone, like "America/Chicago", for writing times and reading Canvas due dates.
  timeZone: string;
  settings: Pick<ReminderSettings, "dayBefore" | "hourBefore" | "phone" | "ntfyTopic" | "email" | "emailAddress">;
  // The Canvas calendar feed, so new assignments get reminders even when the app stays closed.
  feedUrl: string;
  // Everything the app would remind about right now (unfinished, not snoozed).
  items: { id: string; title: string; course: string; due: number; label: string; url?: string }[];
  // Canvas work that's checked off, and snoozed work with when it comes back.
  doneIds: string[];
  snoozes: Record<string, number>;
}

const MAX_ITEMS = 500;
const MAX_IDS = 5000;

function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Checks a payload from the app; returns null if it isn't one.
export function parsePayload(raw: unknown): SyncPayload | null {
  const p = raw as Partial<SyncPayload> | null;
  if (!p || p.version !== 1 || typeof p.syncedAt !== "number" || !isTimeZone(p.timeZone)) return null;
  const s = (p.settings ?? {}) as Partial<SyncPayload["settings"]>;
  const topic = typeof s.ntfyTopic === "string" && isValidTopic(s.ntfyTopic) ? s.ntfyTopic : "";
  const address = typeof s.emailAddress === "string" && isValidEmail(s.emailAddress) ? s.emailAddress.trim() : "";
  const settings = {
    dayBefore: s.dayBefore !== false,
    hourBefore: s.hourBefore !== false,
    phone: s.phone === true && topic !== "",
    ntfyTopic: topic,
    email: s.email === true && address !== "",
    emailAddress: address,
  };
  const feedUrl = typeof p.feedUrl === "string" && /^https:\/\/canvas\.illinois\.edu\/feeds\/calendars\/[\w.-]+\.ics$/.test(p.feedUrl) ? p.feedUrl : "";
  const items = (Array.isArray(p.items) ? p.items : [])
    .filter(
      (item) =>
        typeof item?.id === "string" &&
        typeof item.title === "string" &&
        typeof item.course === "string" &&
        typeof item.label === "string" &&
        typeof item.due === "number" &&
        Number.isFinite(item.due) &&
        (item.url === undefined || (typeof item.url === "string" && /^https?:\/\//.test(item.url))),
    )
    .slice(0, MAX_ITEMS)
    .map((item) => ({ id: item.id, title: item.title.slice(0, 200), course: item.course.slice(0, 40), due: item.due, label: item.label.slice(0, 20), url: item.url }));
  const doneIds = (Array.isArray(p.doneIds) ? p.doneIds : []).filter((id): id is string => typeof id === "string").slice(0, MAX_IDS);
  const snoozes = Object.fromEntries(
    Object.entries(typeof p.snoozes === "object" && p.snoozes !== null ? p.snoozes : {})
      .filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]))
      .slice(0, MAX_IDS),
  );
  return { version: 1, syncedAt: p.syncedAt, timeZone: p.timeZone, settings, feedUrl, items, doneIds, snoozes };
}

// The instant a wall-clock time happens in a timezone ("Oct 23, 11:59 PM in Chicago" → a Date).
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month, day, hour, minute);
  // How far the timezone is from UTC at that moment (checked twice to settle across a DST change).
  const offsetAt = (time: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
        .formatToParts(new Date(time))
        .map((part) => [part.type, part.value]),
    );
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)) - time;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

// Canvas assignments read on the server: the feed gives date-only due dates as a calendar day, and
// the server's clock is UTC, so those are moved to 11:59 PM in the user's timezone.
export function canvasReminderItems(assignments: Assignment[], timeZone: string): ReminderItem[] {
  return assignments.map((assignment) => ({
    id: assignment.id,
    title: assignment.title,
    course: assignment.course,
    due: assignment.allDay ? zonedTime(assignment.due.getFullYear(), assignment.due.getMonth(), assignment.due.getDate(), 23, 59, timeZone) : assignment.due,
    label: "Assignment",
    url: assignment.url,
  }));
}

// What to remind about: everything the app synced, plus Canvas assignments it didn't know about yet
// (new since it was last open), leaving out checked-off and snoozed work.
export function mergeItems(payload: SyncPayload, canvas: ReminderItem[], now: Date): ReminderItem[] {
  const done = new Set(payload.doneIds);
  const snoozed = (id: string) => (payload.snoozes[id] ?? 0) > now.getTime();
  const merged = new Map<string, ReminderItem>();
  for (const item of payload.items) merged.set(item.id, { ...item, due: new Date(item.due) });
  for (const item of canvas) {
    // The feed is fresher than the last sync, so its due date wins for items both know about.
    if (done.has(item.id) || snoozed(item.id)) continue;
    merged.set(item.id, item);
  }
  return [...merged.values()].filter((item) => !done.has(item.id) && !snoozed(item.id));
}

// Sent reminders are remembered for a few days so none is sent twice.
export const SENT_KEEP_MS = 4 * 24 * 60 * 60 * 1000;

export function pruneSent(sent: Record<string, number>, now: Date): Record<string, number> {
  return Object.fromEntries(Object.entries(sent).filter(([, at]) => at > now.getTime() - SENT_KEEP_MS));
}

// Constant-time comparison for the sync key, so its length and letters can't be guessed by timing.
export function sameKey(given: string, expected: string): boolean {
  if (!expected || given.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < given.length; i++) difference |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

// A browser test run's result, sent by the laptop after `npm run tasks` or `npm run simulate`
// (browser-tests/run.ts) and shown in the app's ☰ More → 🩺 Health.
export interface TestRunSummary {
  kind: "tasks" | "simulate";
  finishedAt: number;
  passed: number;
  failed: number;
  total: number;
  failures: string[];
  warnings: string[];
  details: string[];
}

const TEST_LINE_LIMIT = 300;
const TEST_LINES = 10;

function shortLines(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((line): line is string => typeof line === "string").slice(0, TEST_LINES).map((line) => line.slice(0, TEST_LINE_LIMIT)) : [];
}

export function parseTestSummary(raw: unknown): TestRunSummary | null {
  if (typeof raw !== "object" || raw === null) return null;
  const source = raw as Record<string, unknown>;
  const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 100_000 ? value : null);
  const [passed, failed, total] = [count(source.passed), count(source.failed), count(source.total)];
  if ((source.kind !== "tasks" && source.kind !== "simulate") || passed === null || failed === null || total === null) return null;
  if (typeof source.finishedAt !== "number" || !Number.isFinite(source.finishedAt)) return null;
  return { kind: source.kind, finishedAt: source.finishedAt, passed, failed, total, failures: shortLines(source.failures), warnings: shortLines(source.warnings), details: shortLines(source.details) };
}

// A device's 🩺 Health log (src/health/upload.ts), kept so `npm run health` on the laptop can read
// it. Cleaned again here: links and keys taken out, at most 200 lines.
export interface HealthReport {
  deviceId: string;
  device: string;
  log: HealthEvent[];
}

export function parseHealthReport(raw: unknown): HealthReport | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { deviceId, device, log } = raw as Record<string, unknown>;
  if (typeof deviceId !== "string" || !/^[a-z0-9]{12}$/.test(deviceId) || typeof device !== "string" || !Array.isArray(log)) return null;
  return { deviceId, device: cleanMessage(device).slice(0, 100), log: sanitizeHealthLog(log) };
}
