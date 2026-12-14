// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadHealthLog } from "../storage";
import type { HealthEvent } from "./log";
import { addHealthEvent, cleanMessage, HEALTH_LOG_LIMIT, sanitizeHealthLog } from "./log";
import { reloadHealthLog, startHealthWatch, useHealthLog } from "./store";
import type { CloudHealth } from "./status";
import { cloudRow, cloudWarning, healthRows } from "./status";

const NOW = new Date(2026, 10, 10, 15, 0);
const minutesAgo = (minutes: number) => NOW.getTime() - minutes * 60_000;
const event = (fields: Partial<HealthEvent>): HealthEvent => ({ at: minutesAgo(1), source: "canvas", level: "ok", message: "Loaded 3 assignments", count: 1, since: minutesAgo(1), ...fields });

describe("what the log keeps", () => {
  it("never keeps a link, key, or token", () => {
    const message = cleanMessage("Couldn't load https://canvas.illinois.edu/feeds/calendars/user_abc123.ics with Bearer abcdefghijklmnopqrstuvwxyzABCDEF123456");
    expect(message).toBe("Couldn't load [link] with [hidden]");
    expect(cleanMessage("word ".repeat(100))).toHaveLength(200);
  });

  it("counts repeated successes on one line instead of filling the log", () => {
    let log: HealthEvent[] = [];
    log = addHealthEvent(log, "email", "ok", "Checked, 3 important emails", minutesAgo(10));
    log = addHealthEvent(log, "canvas", "ok", "Loaded 5 assignments", minutesAgo(9));
    log = addHealthEvent(log, "email", "ok", "Checked, 4 important emails", minutesAgo(8));
    expect(log.map((each) => [each.source, each.count, each.message])).toEqual([
      ["email", 2, "Checked, 4 important emails"],
      ["canvas", 1, "Loaded 5 assignments"],
    ]);
    expect(log[0].since).toBe(minutesAgo(10));
  });

  it("keeps each different problem, but counts the same problem repeating", () => {
    let log: HealthEvent[] = [];
    log = addHealthEvent(log, "email", "ok", "Checked", minutesAgo(10));
    log = addHealthEvent(log, "email", "error", "Couldn't check email: offline", minutesAgo(8));
    log = addHealthEvent(log, "email", "error", "Couldn't check email: offline", minutesAgo(6));
    log = addHealthEvent(log, "email", "error", "Couldn't check email: Gmail said no", minutesAgo(4));
    log = addHealthEvent(log, "email", "ok", "Checked", minutesAgo(2));
    expect(log.map((each) => `${each.level} ×${each.count}`)).toEqual(["ok ×1", "error ×1", "error ×2", "ok ×1"]);
  });

  it("stays at most 200 lines, and ignores damaged saved data", () => {
    let log: HealthEvent[] = [];
    for (let i = 0; i < 250; i++) log = addHealthEvent(log, "app", "error", `Problem ${i}`, i);
    expect(log).toHaveLength(HEALTH_LOG_LIMIT);
    expect(log[0].message).toBe("Problem 249");
    expect(sanitizeHealthLog([{ at: 1, source: "canvas", level: "ok", message: "fine" }, { at: "x" }, null, { at: 2, source: "mars", level: "ok", message: "" }])).toEqual([
      { at: 1, source: "canvas", level: "ok", message: "fine", count: 1, since: 1 },
    ]);
    expect(sanitizeHealthLog("nonsense")).toEqual([]);
  });
});

describe("the status lines", () => {
  const noCloud: CloudHealth = { connected: false, status: null, error: "" };
  const cloudThatRan = (minutes: number, extra: Partial<NonNullable<CloudHealth["status"]>> = {}): CloudHealth => ({
    connected: true,
    error: "",
    status: { lastRunAt: minutesAgo(minutes), lastSyncAt: 0, lastError: "", canvasCount: 42, gmailReady: true, gmailConnected: true, gmailBroken: false, log: [], ...extra },
  });

  it("says what isn't set up yet instead of showing a problem", () => {
    expect(healthRows([], noCloud, NOW).map((row) => row.level)).toEqual(["off", "off", "off", "off"]);
  });

  it("is green with the last result, and red with the problem", () => {
    const rows = healthRows([event({}), event({ source: "email", level: "error", message: "Couldn't check email: offline" })], noCloud, NOW);
    expect(rows[0]).toMatchObject({ level: "ok", detail: "Loaded 3 assignments · 1m ago" });
    expect(rows[1]).toMatchObject({ level: "error", detail: "Couldn't check email: offline · 1m ago" });
  });

  it("warns when email has gone quiet, but Canvas (loaded only when the app opens) never does", () => {
    const rows = healthRows([event({ at: minutesAgo(600) }), event({ source: "email", at: minutesAgo(20) })], noCloud, NOW);
    expect(rows[0].level).toBe("ok");
    expect(rows[1]).toMatchObject({ level: "warn", detail: "No check in 20 minutes. Open the Email tab to check now." });
    // A check 14 minutes ago is still fine (Stryker found nothing tested this side of the line).
    expect(healthRows([event({ source: "email", at: minutesAgo(14) })], noCloud, NOW)[1].level).toBe("ok");
  });

  it("warns when syncing has gone quiet, but only while the devices are linked", () => {
    const linked: CloudHealth = { connected: true, status: null, error: "" };
    const sync = (minutes: number) => event({ source: "sync", message: "In step with your other devices", at: minutesAgo(minutes) });
    expect(healthRows([sync(9)], linked, NOW)[2].level).toBe("ok");
    expect(healthRows([sync(11)], linked, NOW)[2]).toMatchObject({ level: "warn", detail: "No check in 11 minutes. Your devices may be out of step." });
    expect(healthRows([sync(600)], noCloud, NOW)[2].level).toBe("ok");
  });

  it("shows the cloud's last run and how many Canvas assignments it read", () => {
    expect(cloudRow(cloudThatRan(4), NOW)).toMatchObject({ level: "ok", detail: "Ran 4m ago, read 42 Canvas assignments" });
    expect(cloudRow(cloudThatRan(30), NOW).level).toBe("ok");
  });

  it("turns red, with a warning when the app opens, if the cloud stops, fails, or Canvas sends it nothing", () => {
    const stopped = cloudThatRan(120);
    expect(cloudRow(stopped, NOW)).toMatchObject({ level: "error", detail: "The cloud hasn't run in 2 hours. It should run every 5 minutes." });
    expect(cloudWarning(stopped, NOW)).toContain("hasn't run");
    expect(cloudWarning(cloudThatRan(3, { lastError: "Canvas answered with an error (503)." }), NOW)).toBe("Ran 3m ago, but: Canvas answered with an error (503).");
    expect(cloudWarning(cloudThatRan(3, { canvasCount: 0 }), NOW)).toContain("0 assignments");
    expect(cloudWarning(cloudThatRan(3), NOW)).toBeNull();
    // This device being offline isn't the cloud's problem.
    expect(cloudWarning({ connected: true, status: null, error: "Couldn't reach the worker." }, NOW)).toBeNull();
    expect(cloudWarning(noCloud, NOW)).toBeNull();
  });
});

describe("the watcher for slow clicks and unexpected errors", () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    localStorage.clear();
    reloadHealthLog();
    vi.unstubAllGlobals();
  });

  it("records an error nothing else caught, and a click that took too long", () => {
    let report: (entries: { name: string; duration: number }[]) => void = () => {};
    class FakeObserver {
      static supportedEntryTypes = ["event"];
      constructor(callback: (list: { getEntries: () => { name: string; duration: number }[] }) => void) {
        report = (entries) => callback({ getEntries: () => entries });
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("PerformanceObserver", FakeObserver);
    stop = startHealthWatch();

    window.dispatchEvent(new ErrorEvent("error", { message: "boom" }));
    report([
      { name: "click", duration: 80 },
      { name: "click", duration: 450 },
      // A second slow click right after isn't logged again.
      { name: "click", duration: 900 },
    ]);
    const log = loadHealthLog();
    expect(log.map((each) => [each.level, each.message])).toEqual([
      ["warn", "Slow: A click took 450 ms to show its result"],
      ["error", "Unexpected error: boom"],
    ]);
    expect(typeof useHealthLog).toBe("function");
  });
});

describe("how long each check took (2026-11-11)", () => {
  const noCloud: CloudHealth = { connected: false, status: null, error: "" };

  it("keeps the last time and the slowest of the repeats, and ignores impossible times", () => {
    let log = addHealthEvent([], "canvas", "ok", "Loaded 3 assignments", minutesAgo(3), 800);
    log = addHealthEvent(log, "canvas", "ok", "Loaded 3 assignments", minutesAgo(2), 4200);
    log = addHealthEvent(log, "canvas", "ok", "Loaded 3 assignments", minutesAgo(1), 900);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ count: 3, ms: 900, slowestMs: 4200 });
    expect(addHealthEvent([], "email", "ok", "Checked", minutesAgo(1), -5)[0].ms).toBeUndefined();
    expect(addHealthEvent([], "email", "ok", "Checked", minutesAgo(1), 60 * 60_000)[0].ms).toBeUndefined();
    expect(sanitizeHealthLog([{ ...event({}), ms: "fast", slowestMs: Number.NaN }])[0]).not.toHaveProperty("ms");
    expect(sanitizeHealthLog([event({ ms: 1500, slowestMs: 3000 })])[0]).toMatchObject({ ms: 1500, slowestMs: 3000 });
  });

  it("shows the time on the line, the slowest when it was much slower, and warns when a check is slow", () => {
    const rows = (fields: Partial<HealthEvent>) => healthRows([event(fields)], noCloud, NOW)[0];
    expect(rows({ ms: 640 })).toMatchObject({ level: "ok", detail: "Loaded 3 assignments · 1m ago · took 640 ms" });
    expect(rows({ ms: 1200, slowestMs: 6000, count: 4 }).detail).toBe("Loaded 3 assignments · 1m ago · took 1.2 s, slowest 6.0 s");
    expect(rows({ ms: 1200, slowestMs: 1500, count: 4 }).detail).toBe("Loaded 3 assignments · 1m ago · took 1.2 s");
    expect(rows({ ms: 10_000 }).level).toBe("ok");
    expect(rows({ ms: 12_300 })).toMatchObject({ level: "warn", detail: "Loaded 3 assignments · 1m ago, but slow: took 12.3 s" });
    expect(rows({ level: "error", message: "Couldn't load Canvas: offline", ms: 15_000 })).toMatchObject({ level: "error", detail: "Couldn't load Canvas: offline · 1m ago · took 15.0 s" });
    // Lines saved before times were kept still show.
    expect(rows({}).detail).toBe("Loaded 3 assignments · 1m ago");
  });
});
