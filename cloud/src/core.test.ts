import { describe, expect, it } from "vitest";
import type { Assignment } from "../../src/assignments";
import type { SyncPayload } from "./core";
import { canvasReminderItems, mergeItems, parsePayload, pruneSent, sameKey, SENT_KEEP_MS, zonedTime } from "./core";

const payload = (overrides: Partial<SyncPayload> = {}): SyncPayload => ({
  version: 1,
  syncedAt: 1,
  timeZone: "America/Chicago",
  settings: { dayBefore: true, hourBefore: true, phone: true, ntfyTopic: "coursework-abcdefghijk23456", email: true, emailAddress: "ryan@illinois.edu" },
  feedUrl: "https://canvas.illinois.edu/feeds/calendars/user_abc123.ics",
  items: [{ id: "manual:x", title: "OWL 6", course: "CHEM 202", due: Date.UTC(2026, 9, 24, 4, 59), label: "Assignment" }],
  doneIds: [],
  snoozes: {},
  ...overrides,
});

describe("zonedTime", () => {
  it("turns a wall-clock time in a timezone into the right instant, across daylight saving", () => {
    // 11:59 PM in Chicago on Oct 23 (CDT, UTC-5) is 4:59 AM UTC on Oct 24.
    expect(zonedTime(2026, 9, 23, 23, 59, "America/Chicago").toISOString()).toBe("2026-10-24T04:59:00.000Z");
    // After DST ends (CST, UTC-6).
    expect(zonedTime(2026, 10, 10, 23, 59, "America/Chicago").toISOString()).toBe("2026-11-11T05:59:00.000Z");
    expect(zonedTime(2026, 9, 23, 9, 0, "UTC").toISOString()).toBe("2026-10-23T09:00:00.000Z");
  });
});

describe("canvasReminderItems", () => {
  it("puts date-only Canvas due dates at 11:59 PM in the user's timezone", () => {
    const allDay: Assignment = { id: "event-assignment-1", title: "HW 11", course: "MATH 231", due: new Date(2026, 9, 23, 23, 59), allDay: true };
    const timed: Assignment = { id: "event-assignment-2", title: "Lab", course: "CHEM 203", due: new Date("2026-10-23T22:00:00Z"), allDay: false };
    const [a, b] = canvasReminderItems([allDay, timed], "America/Chicago");
    expect(a.due.toISOString()).toBe("2026-10-24T04:59:00.000Z");
    expect(b.due.toISOString()).toBe("2026-10-23T22:00:00.000Z");
  });
});

describe("mergeItems", () => {
  const now = new Date("2026-10-22T18:00:00Z");
  const canvas = [
    { id: "c-new", title: "New HW", course: "MATH 231", due: new Date("2026-10-23T05:00:00Z"), label: "Assignment" },
    { id: "c-done", title: "Done HW", course: "MATH 231", due: new Date("2026-10-23T05:00:00Z"), label: "Assignment" },
    { id: "c-snoozed", title: "Snoozed", course: "LAS 122", due: new Date("2026-10-23T05:00:00Z"), label: "Assignment" },
  ];

  it("adds new Canvas work, keeps synced items, and leaves out checked-off and snoozed work", () => {
    const merged = mergeItems(payload({ doneIds: ["c-done", "manual:gone"], snoozes: { "c-snoozed": now.getTime() + 60_000 } }), canvas, now);
    expect(merged.map((item) => item.id).sort()).toEqual(["c-new", "manual:x"]);
  });

  it("reminds about OWL assignments the app synced, until they're submitted", () => {
    const owl = { id: "owl:2148284638", title: "OWL homework", course: "CHEM 202", due: Date.UTC(2026, 10, 6, 3, 0), label: "Assignment", url: "https://canvas.illinois.edu/courses/1/modules/items/9" };
    const synced = parsePayload(payload({ items: [owl] }));
    expect(synced?.items).toEqual([owl]);
    expect(mergeItems(synced!, [], now).map((item) => item.id)).toEqual(["owl:2148284638"]);
    expect(mergeItems({ ...synced!, doneIds: ["owl:2148284638"] }, [], now)).toEqual([]);
  });

  it("brings snoozed work back once the snooze ends", () => {
    const merged = mergeItems(payload({ snoozes: { "c-snoozed": now.getTime() - 1 } }), canvas, now);
    expect(merged.map((item) => item.id)).toContain("c-snoozed");
  });
});

describe("parsePayload", () => {
  it("accepts what the app sends and cleans up anything off", () => {
    expect(parsePayload(payload())).toEqual(payload());
    expect(parsePayload({ ...payload(), version: 2 })).toBeNull();
    expect(parsePayload({ ...payload(), timeZone: "Mars/Olympus" })).toBeNull();
    const messy = parsePayload({
      ...payload(),
      feedUrl: "https://evil.example/feed.ics",
      settings: { phone: true, ntfyTopic: "short", email: true, emailAddress: "nope" },
      items: [{ id: "a", title: "x", course: "", due: "soon", label: "Assignment" }, { id: "b", title: "y", course: "", due: 5, label: "Exam", url: "javascript:alert(1)" }],
    });
    expect(messy?.feedUrl).toBe("");
    expect(messy?.settings).toMatchObject({ phone: false, email: false });
    expect(messy?.items).toEqual([]);
  });
});

describe("sent reminders and the sync key", () => {
  it("forgets sent reminders after a few days", () => {
    const now = new Date(1_000_000_000_000);
    expect(pruneSent({ old: now.getTime() - SENT_KEEP_MS - 1, recent: now.getTime() - 1000 }, now)).toEqual({ recent: now.getTime() - 1000 });
  });

  it("compares keys exactly", () => {
    expect(sameKey("abc123", "abc123")).toBe(true);
    expect(sameKey("abc124", "abc123")).toBe(false);
    expect(sameKey("abc", "abc123")).toBe(false);
    expect(sameKey("", "")).toBe(false);
  });
});
