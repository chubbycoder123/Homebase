// @vitest-environment jsdom
// ☰ More → 🧹 Simplify: hiding sections and features that aren't used, the way Ryan described:
// turn off Class schedule and it leaves Assignments, the Guide shows it as hidden with a way back,
// Show everything brings it all back, and Essentials only keeps the basics.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { sanitizeSimplify, SIMPLIFY_ITEMS } from "./layout/simplify";
import { FEATURES } from "./guide/features";
import { loadSentReminderKeys, loadSimplifyHidden, saveSavedEvents, saveSimplifyHidden } from "./storage";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function openApp() {
  await act(async () => {
    render(<App />);
  });
}

const click = (element: Element) => act(async () => fireEvent.click(element));

async function openMorePanel(name: RegExp) {
  await click(screen.getByRole("button", { name: /More/ }));
  await click(screen.getByRole("menuitem", { name }));
}

async function openSimplify() {
  await openMorePanel(/Simplify/);
  return screen.getByRole("region", { name: "Simplify" });
}

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent?.replace(/\P{L}/gu, ""));

describe("the Simplify list", () => {
  it("only names real Guide features, and keeps saved choices it knows", () => {
    const featureIds = new Set(FEATURES.map((feature) => feature.id));
    for (const item of SIMPLIFY_ITEMS) for (const feature of item.features) expect(featureIds.has(feature), `${item.id} → ${feature}`).toBe(true);
    expect(sanitizeSimplify(["steps", "steps", "made-up", 7, null])).toEqual(["steps"]);
    expect(sanitizeSimplify("nonsense")).toEqual([]);
  });
});

describe("hiding a section", () => {
  it("takes Class schedule off Assignments, marks it hidden in the Guide, and Show it again brings it back", async () => {
    await openApp();
    expect(screen.getByText("Class schedule", { selector: ".fold-title" })).toBeTruthy();
    const panel = await openSimplify();
    await click(within(panel).getByRole("checkbox", { name: "Class schedule" }));
    expect(screen.queryByText("Class schedule", { selector: ".fold-title" })).toBeNull();
    expect(loadSimplifyHidden()).toEqual(["assignments:schedule"]);

    await openMorePanel(/Guide/);
    const guide = screen.getByRole("region", { name: /Guide/ });
    const entry = within(guide).getByText("Class schedule", { selector: ".guide-feature-name" }).closest("li")!;
    expect(entry.textContent).toMatch(/hidden in 🧹 Simplify/);
    await click(within(entry).getByRole("button", { name: /Show “Class schedule” again/ }));
    expect(loadSimplifyHidden()).toEqual([]);
    expect((within(screen.getByRole("region", { name: "Simplify" })).getByRole("checkbox", { name: "Class schedule" }) as HTMLInputElement).checked).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it("keeps what was in a hidden section, so it's all there when shown again", async () => {
    await openApp();
    await act(async () => fireEvent.change(screen.getByPlaceholderText("Add a task that repeats every day"), { target: { value: "Walk the dog" } }));
    await act(async () => fireEvent.submit(screen.getByPlaceholderText("Add a task that repeats every day").closest("form")!));
    const panel = await openSimplify();
    await click(within(panel).getByRole("checkbox", { name: "Daily tasks" }));
    expect(screen.queryByText("Walk the dog")).toBeNull();
    cleanup();
    await openApp();
    await click(within(await openSimplify()).getByRole("checkbox", { name: "Daily tasks" }));
    expect(screen.getByText("Walk the dog")).toBeTruthy();
  });

  it("hides buttons on each assignment, like Steps and Snooze", async () => {
    await openApp();
    const due = new Date();
    due.setDate(due.getDate() + 2);
    const day = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    await act(async () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Essay" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Due date"), { target: { value: day } }));
    await click(screen.getByRole("button", { name: "Add assignment" }));
    expect(screen.getByRole("button", { name: "Steps for “Essay”" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Snooze “Essay”" })).toBeTruthy();
    const panel = await openSimplify();
    await click(within(panel).getByRole("checkbox", { name: "☑ Steps" }));
    await click(within(panel).getByRole("checkbox", { name: "💤 Snooze assignments" }));
    await click(within(panel).getByRole("checkbox", { name: "+ Add assignment" }));
    expect(screen.queryByRole("button", { name: "Steps for “Essay”" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Snooze “Essay”" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Add assignment" })).toBeNull();
    expect(screen.getByText("Essay")).toBeTruthy();
  });

  it("hides ☰ More items and the Search button, but / still opens Search", async () => {
    saveSimplifyHidden(["search", "more:backup"]);
    await openApp();
    expect(screen.queryByRole("button", { name: /Search/ })).toBeNull();
    await click(screen.getByRole("button", { name: /More/ }));
    expect(screen.queryByRole("menuitem", { name: /Backup/ })).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Simplify/ })).toBeTruthy();
    await act(async () => fireEvent.keyDown(window, { key: "/" }));
    expect(screen.getByRole("searchbox")).toBeTruthy();
  });

  it("marks hidden features in Search, and choosing one opens Simplify at its switch", async () => {
    saveSimplifyHidden(["focus:stats"]);
    await openApp();
    await act(async () => fireEvent.keyDown(window, { key: "/" }));
    await act(async () => fireEvent.change(screen.getByRole("searchbox"), { target: { value: "focus stats" } }));
    const result = screen.getAllByRole("option").find((option) => option.querySelector(".search-result-title")?.textContent === "Focus stats")!;
    expect(result.textContent).toMatch(/Hidden in 🧹 Simplify/);
    await click(result);
    const panel = screen.getByRole("region", { name: "Simplify" });
    expect((within(panel).getByRole("checkbox", { name: "Focus stats" }) as HTMLInputElement).checked).toBe(false);
  });
});

describe("Essentials only and Show everything", () => {
  it("keeps only assignments, daily tasks, email, and the timer, and Show everything brings the rest back", async () => {
    await openApp();
    const panel = await openSimplify();
    await click(within(panel).getByRole("button", { name: "Essentials only" }));
    expect(tabNames()).toEqual(["Assignments", "Email", "Focus"]);
    expect(screen.getByText("Daily tasks", { selector: ".fold-title" })).toBeTruthy();
    expect(screen.queryByText("Big events", { selector: ".fold-title" })).toBeNull();
    expect(screen.queryByText("Class schedule", { selector: ".fold-title" })).toBeNull();
    await click(screen.getByRole("tab", { name: /Focus/ }));
    expect(screen.getByRole("button", { name: /Start/ })).toBeTruthy();
    expect(screen.queryByText("Focus stats", { selector: ".fold-title" })).toBeNull();
    expect(screen.queryByText("Blocked sites", { selector: ".fold-title" })).toBeNull();

    await click(within(panel).getByRole("button", { name: "Show everything" }));
    expect(tabNames()).toEqual(["Assignments", "Email", "Focus", "Study", "Grades", "Weather"]);
    expect(loadSimplifyHidden()).toEqual([]);
    expect(screen.getByText("Focus stats", { selector: ".fold-title" })).toBeTruthy();
  });

  it("can be undone, putting back exactly what was hidden before", async () => {
    saveSimplifyHidden(["steps"]);
    await openApp();
    const panel = await openSimplify();
    await click(within(panel).getByRole("button", { name: "Essentials only" }));
    await click(within(panel).getByRole("button", { name: "Undo" }));
    expect(loadSimplifyHidden()).toEqual(["steps"]);
    expect(tabNames()).toHaveLength(6);
  });

  it("hides and shows whole tabs too, but never the last one", async () => {
    await openApp();
    const panel = await openSimplify();
    for (const tab of ["Email", "Focus", "Study", "Grades", "Weather"]) await click(within(panel).getByRole("checkbox", { name: `The whole ${tab} tab` }));
    expect(tabNames()).toEqual(["Assignments"]);
    expect((within(panel).getByRole("checkbox", { name: /The whole Assignments tab/ }) as HTMLInputElement).disabled).toBe(true);
    expect((within(panel).getByRole("checkbox", { name: "Focus stats" }) as HTMLInputElement).disabled).toBe(true);
  });
});

// Found by an independent review (2026-11-11): exam and event reminders, and "next exam" in the
// Today line, came from the Big events section itself, so hiding it stopped them without a word.
describe("a hidden Big events section", () => {
  afterEach(() => vi.useRealTimers());

  it("still reminds about an exam and shows it in the Today line", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(2026, 10, 11, 14, 0));
    saveSavedEvents([{ id: "exam-1", title: "Midterm 2", day: "2026-11-11", time: "14:30", kind: "exam", course: "" }]);
    saveSimplifyHidden(["assignments:events"]);
    await openApp();
    expect(screen.queryByText("Big events")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Today at a glance" }).textContent).toContain("Midterm 2");
    // Reminders are checked once a minute.
    await act(async () => vi.advanceTimersByTime(60_000));
    expect([...loadSentReminderKeys()].some((key) => key.startsWith("exam-1|hour|"))).toBe(true);
  });
});
