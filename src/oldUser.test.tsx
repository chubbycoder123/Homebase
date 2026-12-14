// @vitest-environment jsdom
// A long-time user: a whole semester of saved data (hundreds of assignments, decks, notes, focus
// sessions), settings from older versions of the app, and yesterday's check-offs. Everything has
// to load, every count has to be right for today, nothing old may come back wrong, and the app
// has to stay quick with this much in it (2026-11-08 sweep).

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { makeBackup, parseBackup, restoreBackup } from "./backup";
import { CLASS_KINDS } from "./schedule/schedule";
import {
  loadTrash,
  readSaved,
  SAVED_KEYS,
  saveClassTimes,
  saveCs124Homework,
  saveDailyList,
  saveDecks,
  saveDoneIds,
  saveEstimates,
  saveFocusSessions,
  saveGrouping,
  saveManualAssignments,
  saveNotes,
  saveOwlAssignments,
  saveSavedEvents,
  saveSnoozes,
  saveTrash,
  writeSaved,
} from "./storage";
import { NOTE_COLORS } from "./study/notes";
import { canvasAssignment, serveCanvas } from "./testing/fakeCanvas";
import type { FeedItem } from "./testing/fakeCanvas";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Monday, November 9, 2026 at noon, eleven weeks into the semester.
const NOW = new Date(2026, 10, 9, 12, 0);
const DAY = 86_400_000;
const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const daysFromNow = (days: number, hour = 23, minute = 59) => {
  const date = new Date(NOW.getTime() + days * DAY);
  date.setHours(hour, minute, 0, 0);
  return date;
};
const COURSES = ["math_231_120268_260836", "chem_202_120268_265938", "rhet_105_120268_1", "cs_124_120268_2"];

// Generous limits, since the full test run shares the computer with many other tests: they catch
// something getting many times slower, not small differences. The real app is checked in a browser.
const LIMIT_MS = 1_000;

let errors: ReturnType<typeof collectConsoleErrors>;

// Writes the semester into storage, the way months of use would have left it.
function seedSemester() {
  // 160 Canvas assignments from late August to mid December, 40 per class. Everything before
  // today is done except three from this week.
  const feed: FeedItem[] = [];
  const done = new Set<string>();
  for (let index = 0; index < 160; index++) {
    const due = daysFromNow(-76 + index * 0.6);
    const item = canvasAssignment(1000 + index, `Homework ${index + 1}`, due, COURSES[index % 4]);
    feed.push(item);
    if (due < NOW) done.add(item.uid);
  }
  const lateThisWeek = feed.filter((item) => item.due < NOW).slice(-3);
  for (const item of lateThisWeek) done.delete(item.uid);
  // Exams in the feed.
  feed.push({ uid: "event-calendar-midterm", summary: "Midterm 2 [math_231_120268_260836]", due: daysFromNow(4, 19, 0) });
  serveCanvas(feed);
  saveDoneIds(done);

  saveManualAssignments(
    Array.from({ length: 10 }, (_, index) => ({ id: `m${index}`, title: `Added ${index}`, course: "CHEM 202", day: dayKey(daysFromNow(index * 3 + 20)), time: "", url: "", repeatUntil: "" })),
  );
  saveOwlAssignments(Array.from({ length: 20 }, (_, index) => ({ id: `${index}`, course: COURSES[1], title: `Due ${index}`, day: dayKey(daysFromNow(-60 + index * 3)), time: "21:00", submitted: index < 13, link: "" })));
  saveCs124Homework(Array.from({ length: 30 }, (_, index) => ({ id: `fall2026-java-${index}`, title: `Lesson ${index}`, lessonDay: dayKey(daysFromNow(-70 + index * 2.5)), done: index < 28, link: "https://www.cs124.org/" })));

  saveDecks(
    Array.from({ length: 15 }, (_, deck) => ({
      id: `d${deck}`,
      name: `Deck ${deck + 1}`,
      createdAt: NOW.getTime() - (60 - deck) * DAY,
      cards: Array.from({ length: 40 }, (_, card) => ({ term: `Term ${deck}-${card}`, definition: `Definition of term ${deck}-${card}` })),
    })),
  );
  saveNotes(
    Array.from({ length: 60 }, (_, index) => ({
      id: `n${index}`,
      course: index % 3 === 0 ? "" : "MATH 231",
      title: "",
      text: `Note ${index}\nDerivative: the rate of change ${index}`,
      color: NOTE_COLORS[index % NOTE_COLORS.length],
      x: (index % 6) * 180,
      y: Math.floor(index / 6) * 160,
      createdAt: NOW.getTime() - index * DAY,
      updatedAt: NOW.getTime() - index * DAY,
    })),
  );
  saveClassTimes(
    COURSES.map((_, index) => ({ id: `c${index}`, course: ["MATH 231", "CHEM 202", "RHET 105", "CS 124"][index], kind: CLASS_KINDS[0], days: index % 2 === 0 ? [1, 3, 5] : [2, 4], start: `${9 + index}:00`.padStart(5, "0"), end: `${9 + index}:50`.padStart(5, "0"), room: "", endsOn: "2026-12-09" })),
  );
  saveSavedEvents([
    { id: "e1", title: "Career fair", day: dayKey(daysFromNow(2)), time: "10:00", kind: "event", course: "" },
    { id: "e-past", title: "Old event", day: dayKey(daysFromNow(-10)), time: "", kind: "event", course: "" },
  ]);
  // 120 focus sessions over the semester, two on each of the last 60 days except today.
  saveFocusSessions(Array.from({ length: 120 }, (_, index) => ({ endedAt: NOW.getTime() - (Math.floor(index / 2) + 1) * DAY, minutes: 25, course: "MATH 231" })));
  // Eight daily tasks, all checked off yesterday.
  const tasks = Array.from({ length: 8 }, (_, index) => ({ id: `t${index}`, text: `Daily ${index}` }));
  saveDailyList({ tasks, doneDate: dayKey(daysFromNow(-1)), doneIds: tasks.map((task) => task.id) });
  // A snooze that ended yesterday, and one that ends tomorrow.
  const upcoming = feed.filter((item) => item.due > NOW && item.uid.startsWith("event-assignment"));
  saveSnoozes({ [upcoming[0].uid]: NOW.getTime() - DAY, [upcoming[1].uid]: NOW.getTime() + DAY });
  saveEstimates(Object.fromEntries(upcoming.slice(0, 10).map((item) => [item.uid, 60])));
  saveGrouping("due");
  // Trash: one deleted last week, one two months ago (past the 30 days it keeps things).
  saveTrash([
    { kind: "note", id: "gone1", label: "Recent note", course: "General", index: 0, deletedAt: NOW.getTime() - 7 * DAY, data: {} },
    { kind: "note", id: "gone2", label: "Ancient note", course: "General", index: 0, deletedAt: NOW.getTime() - 60 * DAY, data: {} },
  ]);
  // A tab layout saved by an older version: plain names, no labelsVersion, a renamed tab.
  writeSaved("tabLayout", JSON.stringify({ order: ["assignments", "email", "focus", "study", "weather"], hidden: ["weather"], names: { assignments: "Homework" }, placement: "top", labelStyle: "text" }));
  return { lateThisWeek, upcoming };
}

// A semester of data takes a few seconds to visit everywhere when the computer is busy.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(NOW);
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  });
const click = async (element: Element) => {
  await act(async () => fireEvent.click(element));
  await settle();
};
const foldLine = (title: string) => [...document.querySelectorAll(".fold-title")].find((element) => element.textContent === title)!.parentElement!.querySelector(".fold-note")!.textContent;
const sectionCount = (tone: string) => document.getElementById(`assignments-${tone}`)?.querySelector(".count")?.textContent ?? null;

// How long something takes, in milliseconds.
async function timed(action: () => Promise<void>): Promise<number> {
  const start = performance.now();
  await action();
  return performance.now() - start;
}

async function openApp() {
  await act(async () => {
    render(<App />);
  });
  await settle();
}

describe("a semester of saved data", () => {
  it("opens quickly with everything in it, and every tab and panel opens", async () => {
    seedSemester();
    const opening = await timed(openApp);
    expect(opening).toBeLessThan(LIMIT_MS * 5);
    for (const tab of screen.getAllByRole("tab")) await click(tab);
    for (const panel of ["Guide", "Reminders", "Theme", "Layout", "Sites", "Backup"]) {
      await click(screen.getByRole("button", { name: /More/ }));
      await click(screen.getByRole("menuitem", { name: new RegExp(panel) }));
    }
  });

  it("gets today's numbers right", async () => {
    const { lateThisWeek, upcoming } = seedSemester();
    await openApp();
    // The three not done from this week, plus OWL homework due this week and not submitted.
    expect(Number(sectionCount("overdue"))).toBeGreaterThanOrEqual(lateThisWeek.length);
    for (const item of lateThisWeek) expect(document.getElementById("assignments-overdue")!.textContent).toContain(item.summary.split(" [")[0]);
    // Yesterday's check-offs don't carry over to today.
    expect(foldLine("Daily tasks")).toContain("8 of 8 left today");
    // The snooze that ended yesterday is back; the one ending tomorrow is listed under Snoozed.
    expect(screen.getByText("💤 Snoozed (1)")).toBeTruthy();
    expect(document.querySelector(".snoozed-list")!.textContent).toContain(upcoming[1].summary.split(" [")[0]);
    expect(document.getElementById("assignments-soon")!.textContent).toContain(upcoming[0].summary.split(" [")[0]);
    // The past saved event is gone; the career fair is next, then the midterm.
    expect(foldLine("Big events")).toMatch(/^2 coming up · next: Career fair/);
    expect(document.querySelector(".today-summary")!.textContent).toContain("Midterm 2");
    // Monday classes: MATH 231 and RHET 105.
    expect(foldLine("Class schedule")).toBe("4 classes · 2 today");
  });

  it("keeps older settings working: plain tab names become icons and names once, renamed and hidden tabs stay", async () => {
    seedSemester();
    await openApp();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent).join()).not.toContain("Weather");
    expect(tabs[0].textContent).toContain("Homework");
    expect(tabs[0].querySelector("[aria-hidden=true]")?.textContent?.trim()).toBeTruthy();
  });

  it("shows the Focus and Study numbers from the whole semester", async () => {
    seedSemester();
    await openApp();
    await click(screen.getByRole("tab", { name: /Focus/ }));
    // No focus yet today, and a 60-day streak waiting to be kept.
    expect(foldLine("Focus stats")).toBe("No focus time yet today · 60-day streak");
    expect(document.querySelector(".focus-stats")!.textContent).toContain("60 days");
    await click(screen.getByRole("tab", { name: /Study/ }));
    expect(screen.getByRole("heading", { name: /Your decks/ }).textContent).toContain("15");
    expect(document.querySelectorAll(".deck")).toHaveLength(15);
    await click(screen.getByRole("tab", { name: "Notes" }));
    expect(screen.getByRole("tablist", { name: "Show notes for" }).textContent).toContain("All 60");
  });

  it("empties the Trash of things deleted over 30 days ago", async () => {
    seedSemester();
    await openApp();
    await click(screen.getByRole("button", { name: /More/ }));
    await click(screen.getByRole("menuitem", { name: /Backup/ }));
    await click(screen.getByRole("button", { name: /Open Trash/ }));
    const trash = document.querySelector(".trash-panel")!.textContent;
    expect(trash).toContain("Recent note");
    expect(trash).not.toContain("Ancient note");
    expect(loadTrash().length).toBeLessThanOrEqual(2);
  });
});

describe("staying quick with a semester of data", () => {
  it("checks off, searches, and switches tabs without waiting", async () => {
    seedSemester();
    await openApp();
    const checkbox = document.querySelector<HTMLInputElement>("#assignments-soon input[type=checkbox]")!;
    expect(await timed(() => click(checkbox))).toBeLessThan(LIMIT_MS);

    await click(screen.getByRole("button", { name: /Search/ }));
    const typing = await timed(async () => {
      await act(async () => fireEvent.change(screen.getByRole("searchbox"), { target: { value: "derivative" } }));
      await settle();
    });
    expect(typing).toBeLessThan(LIMIT_MS);
    expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
    await act(async () => fireEvent.keyDown(document.body, { key: "Escape" }));

    for (const tab of screen.getAllByRole("tab")) expect(await timed(() => click(tab))).toBeLessThan(LIMIT_MS);
  });

  it("doesn't redo the whole list each minute", async () => {
    seedSemester();
    await openApp();
    const before = document.getElementById("assignments-soon");
    const minute = await timed(async () => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
    });
    expect(minute).toBeLessThan(LIMIT_MS);
    expect(document.getElementById("assignments-soon")).toBe(before);
  });
});

describe("a backup made by the app when it was still called Coursework Dashboard", () => {
  it("still restores", () => {
    seedSemester();
    const backup = makeBackup(SAVED_KEYS, readSaved, NOW);
    const text = JSON.stringify({ ...backup, app: "coursework-dashboard" });
    localStorage.clear();
    const parsed = parseBackup(text, SAVED_KEYS);
    expect(typeof parsed).not.toBe("string");
    expect(restoreBackup(parsed as Exclude<typeof parsed, string>, SAVED_KEYS, readSaved, writeSaved)).toBe(true);
    expect(JSON.parse(readSaved("flashcardDecks")!)).toHaveLength(15);
  });
});
