// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { loadHealthLog } from "../storage";
import type { TestRunSummary } from "../reminders/cloud";
import { runSelfCheck, SELF_CHECK_PREFIX, selfCheckOncePerDay, STORAGE_WARN_CHARACTERS } from "./selfCheck";
import type { CloudHealth } from "./status";
import { testRows } from "./status";
import { reloadHealthLog } from "./store";

afterEach(() => {
  localStorage.clear();
  reloadHealthLog();
});

const deck = (id: string) => ({ id, name: `Deck ${id}`, cards: [{ term: "a", definition: "b" }], createdAt: 1 });

describe("the daily self-check", () => {
  it("is all clear for a new user, and runs once a day", () => {
    const morning = new Date(2026, 10, 11, 8);
    expect(selfCheckOncePerDay(morning)).toEqual({ checks: 4, problems: [] });
    expect(selfCheckOncePerDay(new Date(2026, 10, 11, 20))).toBeNull();
    expect(selfCheckOncePerDay(new Date(2026, 10, 12, 7))).not.toBeNull();
    expect(loadHealthLog()[0]).toMatchObject({ source: "app", level: "ok", message: `${SELF_CHECK_PREFIX}: all clear (4 checks)` });
  });

  it("finds damaged data the screens would quietly skip, things saved twice, and storage running out", () => {
    localStorage.setItem("stickyNotes", "{not json");
    localStorage.setItem("manualAssignments", JSON.stringify([{ id: "x", title: "Fine", course: "", day: "2026-11-12", time: "", url: "" }, { broken: true }]));
    localStorage.setItem("flashcardDecks", JSON.stringify([deck("1"), deck("1")]));
    localStorage.setItem("themePhoto", "x".repeat(STORAGE_WARN_CHARACTERS));
    const { problems } = runSelfCheck();
    expect(problems.join("\n")).toContain("Saved “stickyNotes” is damaged");
    expect(problems.join("\n")).toContain("1 added assignment(s) couldn't be read");
    expect(problems.join("\n")).toContain("1 flashcard deck(s) saved twice");
    expect(problems.join("\n")).toMatch(/Saved data is 4\.0 MB of about 5 MB/);
    // The photo and the Canvas link are plain text, not damage.
    expect(problems.join("\n")).not.toContain("themePhoto");
  });
});

describe("the Automated tests lines in Health", () => {
  const NOW = new Date(2026, 10, 11, 12);
  const run = (fields: Partial<TestRunSummary>): TestRunSummary => ({
    kind: "tasks",
    finishedAt: NOW.getTime() - 2 * 3_600_000,
    passed: 12,
    failed: 0,
    total: 12,
    failures: [],
    warnings: [],
    details: [],
    ...fields,
  });
  const cloudWith = (tasks: TestRunSummary | null, simulate: TestRunSummary | null = null): CloudHealth => ({
    connected: true,
    error: "",
    status: { lastRunAt: 0, lastSyncAt: 0, lastError: "", gmailReady: true, gmailConnected: true, gmailBroken: false, log: [], tests: { tasks, simulate } },
  });

  it("shows passes, failures with what failed, and runs that have stopped", () => {
    const [tasks, simulate, selfCheck] = testRows([], cloudWith(run({}), run({ kind: "simulate", passed: 2, total: 2, details: ["phone: 150 actions, slowest 140 ms"] })), NOW, SELF_CHECK_PREFIX);
    expect(tasks).toMatchObject({ level: "ok", detail: "12 of 12 passed · 2h ago" });
    expect(simulate.detail).toBe("2 of 2 passed · 2h ago · phone: 150 actions, slowest 140 ms");
    expect(selfCheck).toMatchObject({ level: "off", detail: "Runs the first time the app opens each day." });

    const failing = testRows([], cloudWith(run({ passed: 10, failed: 2, failures: ["phone: dark mode — expected dark"] })), NOW, SELF_CHECK_PREFIX)[0];
    expect(failing).toMatchObject({ level: "error", detail: "2 of 12 failed · 2h ago", notes: ["phone: dark mode — expected dark"] });

    const old = testRows([], cloudWith(run({ finishedAt: NOW.getTime() - 3 * 86_400_000 })), NOW, SELF_CHECK_PREFIX)[0];
    expect(old).toMatchObject({ level: "warn" });
    expect(old.detail).toContain("No run in 3 days");
  });

  it("shows warnings, like the page scrolling sideways on a phone, without calling it a failure", () => {
    const row = testRows([], cloudWith(run({ warnings: ["phone: scrolls sideways by 40px"] })), NOW, SELF_CHECK_PREFIX)[0];
    expect(row).toMatchObject({ level: "warn", detail: "12 of 12 passed · 2h ago · 1 warning", notes: ["phone: scrolls sideways by 40px"] });
  });

  it("says how results get here when the cloud isn't set up, and shows the self-check from the log", () => {
    selfCheckOncePerDay(NOW);
    const rows = testRows(loadHealthLog(), { connected: false, status: null, error: "" }, NOW, SELF_CHECK_PREFIX);
    expect(rows[0].detail).toContain("Set it up in ☰ More → 🔔 Reminders");
    expect(rows[2].level).toBe("ok");
    expect(rows[2].detail.startsWith("all clear (4 checks) · ")).toBe(true);
  });
});
