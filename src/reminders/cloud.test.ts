import { describe, expect, it } from "vitest";
import { parsePayload } from "../../cloud/src/core";
import { buildPayload, linkCode, newSyncKey, normalizeWorkerUrl, parseLinkCode, sanitizeCloud } from "./cloud";
import { DEFAULT_REMINDER_SETTINGS } from "./reminders";

describe("cloud settings", () => {
  it("accepts only an https worker address, without a path's extras", () => {
    expect(normalizeWorkerUrl(" https://coursework-reminders.ryan.workers.dev/ ")).toBe("https://coursework-reminders.ryan.workers.dev");
    expect(normalizeWorkerUrl("http://coursework-reminders.ryan.workers.dev")).toBeNull();
    expect(normalizeWorkerUrl("https://x.workers.dev/?key=secret")).toBeNull();
    expect(normalizeWorkerUrl("not a url")).toBeNull();
  });

  it("makes long random sync keys and keeps only valid saved settings", () => {
    const key = newSyncKey();
    expect(key).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(newSyncKey()).not.toBe(key);
    expect(sanitizeCloud({ url: "https://x.workers.dev", key, connected: true })).toEqual({ url: "https://x.workers.dev", key, connected: true });
    expect(sanitizeCloud({ url: "https://x.workers.dev", key: "short", connected: true })).toEqual({ url: "https://x.workers.dev", key: "", connected: false });
  });
});

describe("buildPayload", () => {
  it("sends what the worker expects, and the worker accepts it", () => {
    const settings = { ...DEFAULT_REMINDER_SETTINGS, phone: true, ntfyTopic: "coursework-abcdefghijk23456" };
    const item = { id: "manual:owl", title: "OWL 6", course: "CHEM 202", due: new Date("2026-10-23T22:00:00Z"), label: "Assignment" };
    const payload = buildPayload(settings, [item], { feedUrl: "https://canvas.illinois.edu/feeds/calendars/user_abc.ics", doneIds: new Set(["x"]), snoozes: { y: 5 }, timeZone: "America/Chicago" }, new Date(1000));
    expect(payload.items[0]).toEqual({ id: "manual:owl", title: "OWL 6", course: "CHEM 202", due: Date.parse("2026-10-23T22:00:00Z"), label: "Assignment" });
    expect(payload.doneIds).toEqual(["x"]);
    // The worker's own check, so the two sides can't drift apart.
    expect(parsePayload(JSON.parse(JSON.stringify(payload)))).toEqual(payload);
  });
});

describe("link codes for another device", () => {
  const cloud = { url: "https://coursework-reminders.example.workers.dev", key: "abcDEF234abcDEF234abcDEF234abcDEF234abcd" };

  it("carries the worker's address and sync key to the other device", () => {
    expect(parseLinkCode(`  ${linkCode(cloud)}\n`)).toEqual(cloud);
  });

  it("refuses anything that isn't a whole link code", () => {
    for (const text of ["", cloud.url, `${cloud.url}#`, `${cloud.url}#short`, `http://example.workers.dev#${cloud.key}`, `${cloud.url}#${cloud.key}#extra`, `${cloud.url}#${cloud.key}!`]) {
      expect(parseLinkCode(text)).toBeNull();
    }
  });
});
