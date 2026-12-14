// @vitest-environment jsdom
// The Assignments tab, feature by feature, the way Ryan uses it: each change shows up right away
// everywhere it should (the list, its counts, the Today line, folded summaries), messages say the
// right thing, it all survives reopening the app, and the list keeps up with the clock while the
// app stays open (2026-11-08 sweep).

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { saveOwlAssignments } from "./storage";
import { canvasAssignment, serveCanvas } from "./testing/fakeCanvas";
import { installFakeExtension } from "./testing/fakeExtension";
import type { FakeExtension } from "./testing/fakeExtension";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Monday, November 9, 2026 at noon, so "today" and "tomorrow" never depend on when tests run.
const NOON = new Date(2026, 10, 9, 12, 0);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute);
const MINUTE = 60_000;

let errors: ReturnType<typeof collectConsoleErrors>;
let extension: FakeExtension | null = null;

beforeEach(() => {
  // Only the clock is faked (and the timers that read it); the app's own waiting stays real.
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(NOON);
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  extension?.uninstall();
  extension = null;
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  // Nothing on this tab should ever make React complain.
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

async function openApp() {
  await act(async () => {
    render(<App />);
  });
  // The feed arrives a moment later.
  for (let wait = 0; wait < 20; wait++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    if (!screen.queryByText("Loading your Canvas assignments…")) break;
  }
}

async function reopenApp() {
  cleanup();
  await openApp();
}

const click = (element: Element) => act(async () => fireEvent.click(element));
const type = (element: Element, value: string) => act(async () => fireEvent.change(element, { target: { value } }));

// Moves the clock forward and lets the app notice, the way a minute passing does.
async function passTime(ms: number) {
  await act(async () => {
    vi.setSystemTime(new Date(Date.now() + ms));
    vi.advanceTimersByTime(5_000);
  });
}

// The titles in a section ("overdue", "soon", "later"), and its count badge.
function section(tone: "overdue" | "soon" | "later") {
  const element = document.getElementById(`assignments-${tone}`);
  return {
    titles: element ? [...element.querySelectorAll(".title")].map((title) => title.textContent) : [],
    count: element?.querySelector(".count")?.textContent ?? null,
  };
}

const todayLine = () => document.querySelector(".today-summary")?.textContent ?? "";
const checkbox = (title: string) => screen.getAllByRole("checkbox", { name: new RegExp(`“${title}”`) })[0];
const row = (title: string) => checkbox(title).closest("li")!;

describe("the Canvas list", () => {
  it("sorts assignments into Overdue, the next 7 days, and Later, and drops ones over a week late", async () => {
    serveCanvas([
      canvasAssignment(1, "HW late", at(9, 9)),
      canvasAssignment(2, "HW ancient", at(1, 9)),
      canvasAssignment(3, "HW tonight", at(9, 23, 59)),
      canvasAssignment(4, "HW next month", at(30, 23, 59)),
    ]);
    await openApp();
    expect(section("overdue")).toEqual({ titles: ["HW late"], count: "1" });
    expect(section("soon")).toEqual({ titles: ["HW tonight"], count: "1" });
    expect(section("later")).toEqual({ titles: ["HW next month"], count: "1" });
    expect(screen.queryByText("HW ancient")).toBeNull();
    expect(row("HW tonight").textContent).toContain("(today)");
    expect(row("HW late").textContent).toContain("MATH 231");
    expect(todayLine()).toContain("1 overdue");
    expect(todayLine()).toContain("1 due today");
  });

  it("says when everything is done, instead of an empty page", async () => {
    serveCanvas([]);
    await openApp();
    expect(screen.getByText("Nothing due. You're all caught up!")).toBeTruthy();
  });

  it("shows Canvas's error with a way to try again, and recovers", async () => {
    const canvas = serveCanvas([canvasAssignment(1, "HW 1", at(10, 9))]);
    canvas.failWith = { status: 502, text: "Canvas answered with an error (502). Try again in a minute." };
    await openApp();
    expect(screen.getByRole("alert").textContent).toContain("Canvas answered with an error (502)");
    canvas.failWith = null;
    await click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("HW 1")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("picks up new and removed assignments on Refresh", async () => {
    const canvas = serveCanvas([canvasAssignment(1, "HW 1", at(10, 9)), canvasAssignment(2, "HW 2", at(11, 9))]);
    await openApp();
    canvas.items = [canvasAssignment(2, "HW 2", at(11, 9)), canvasAssignment(3, "HW 3", at(12, 9))];
    await click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("HW 3");
    expect(section("soon")).toEqual({ titles: ["HW 2", "HW 3"], count: "2" });
  });

  it("goes back to the link box after Change feed link, and keeps added assignments", async () => {
    serveCanvas([canvasAssignment(1, "HW 1", at(10, 9))]);
    await openApp();
    await click(screen.getByRole("button", { name: "Change feed link" }));
    expect(screen.getByLabelText("Your Canvas calendar feed link")).toBeTruthy();
    expect(screen.queryByText("HW 1")).toBeNull();
  });
});

describe("checking off", () => {
  it("moves a finished assignment to Completed and updates every count, with Undo", async () => {
    serveCanvas([canvasAssignment(1, "HW late", at(9, 9)), canvasAssignment(2, "HW tonight", at(9, 23))]);
    await openApp();
    await click(checkbox("HW tonight"));
    expect(screen.getByText("Marked “HW tonight” as done.")).toBeTruthy();
    expect(section("soon").count).toBeNull();
    expect(screen.getByText("Completed (1)")).toBeTruthy();
    expect(todayLine()).not.toMatch(/[0-9]+ due today/);

    await click(checkbox("HW late"));
    expect(section("overdue").count).toBeNull();
    expect(todayLine()).not.toContain("overdue");
    expect(todayLine()).toContain("Nothing due today");

    await click(screen.getByRole("button", { name: "Undo" }));
    expect(section("overdue").titles).toEqual(["HW late"]);
    expect(todayLine()).toContain("1 overdue");
  });

  it("remembers check-offs after the app is opened again", async () => {
    serveCanvas([canvasAssignment(1, "HW tonight", at(9, 23))]);
    await openApp();
    await click(checkbox("HW tonight"));
    await reopenApp();
    expect(screen.getByText("Completed (1)")).toBeTruthy();
    expect((checkbox("HW tonight") as HTMLInputElement).checked).toBe(true);
  });

  it("says how many Mark all done marked, with the right grammar for one", async () => {
    const canvas = serveCanvas([canvasAssignment(1, "HW late", at(9, 9))]);
    await openApp();
    await click(screen.getByRole("button", { name: "Mark all done" }));
    expect(screen.getByText("Marked 1 overdue assignment as done.")).toBeTruthy();

    canvas.items = [canvasAssignment(2, "HW a", at(9, 8)), canvasAssignment(3, "HW b", at(9, 10))];
    await click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("HW b");
    await click(screen.getByRole("button", { name: "Mark all done" }));
    expect(screen.getByText("Marked 2 overdue assignments as done.")).toBeTruthy();
  });
});

describe("keeping up with the clock while the app is open", () => {
  it("moves an assignment to Overdue once its due time passes", async () => {
    serveCanvas([canvasAssignment(1, "Quiz", at(9, 12, 2))]);
    await openApp();
    expect(section("soon").titles).toEqual(["Quiz"]);
    expect(todayLine()).toContain("1 due today");

    await passTime(3 * MINUTE);
    expect(section("overdue").titles).toEqual(["Quiz"]);
    expect(section("soon").count).toBeNull();
    expect(todayLine()).toContain("1 overdue");
  });

  it("says “today” instead of “tomorrow” after midnight", async () => {
    serveCanvas([canvasAssignment(1, "Lab", at(10, 15))]);
    await openApp();
    expect(row("Lab").textContent).toContain("(tomorrow)");
    expect(todayLine()).not.toMatch(/[0-9]+ due today/);

    await passTime(12 * 60 * MINUTE + MINUTE);
    expect(row("Lab").textContent).toContain("(today)");
    expect(todayLine()).toContain("1 due today");
  });

  it("brings a snoozed assignment back on its day without a reload", async () => {
    serveCanvas([canvasAssignment(1, "Essay", at(12, 23))]);
    await openApp();
    await click(screen.getByRole("button", { name: "Snooze “Essay”" }));
    await click(screen.getByRole("button", { name: "Tomorrow" }));
    expect(section("soon").count).toBeNull();

    await passTime(12 * 60 * MINUTE + MINUTE);
    expect(section("soon").titles).toEqual(["Essay"]);
  });

  it("doesn't redraw the whole page every minute when nothing moved", async () => {
    serveCanvas([canvasAssignment(1, "Later HW", at(25, 9))]);
    await openApp();
    const before = document.querySelector(".today-summary");
    await passTime(MINUTE);
    await passTime(MINUTE);
    // The Today line is the same element with the same text: only what changed is redrawn.
    expect(document.querySelector(".today-summary")).toBe(before);
    expect(section("later").titles).toEqual(["Later HW"]);
  });
});

describe("Show by", () => {
  it("groups by class or shows the week, and remembers the choice", async () => {
    serveCanvas([canvasAssignment(1, "Calc HW", at(10, 9)), canvasAssignment(2, "Chem lab", at(11, 9), "chem_203_120268_1")]);
    await openApp();
    await click(screen.getByRole("button", { name: "Class" }));
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(expect.arrayContaining([expect.stringContaining("CHEM 203"), expect.stringContaining("MATH 231")]));

    await click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByText("Calc HW")).toBeTruthy();
    await reopenApp();
    expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("snooze", () => {
  it("hides an assignment, lists it under Snoozed, and brings it back", async () => {
    serveCanvas([canvasAssignment(1, "Essay", at(12, 23))]);
    await openApp();
    await click(screen.getByRole("button", { name: "Snooze “Essay”" }));
    await click(screen.getByRole("button", { name: "Tomorrow" }));
    expect(screen.getByText(/Snoozed “Essay” until/)).toBeTruthy();
    expect(screen.getByText("💤 Snoozed (1)")).toBeTruthy();

    await click(screen.getByRole("button", { name: "Bring back now" }));
    expect(screen.getByText("“Essay” is back in your list.")).toBeTruthy();
    expect(section("soon").titles).toEqual(["Essay"]);
    expect(screen.queryByText(/💤 Snoozed/)).toBeNull();
  });
});

describe("steps", () => {
  it("shows progress on the row and offers to mark the assignment done when all are checked", async () => {
    serveCanvas([canvasAssignment(1, "Project", at(13, 23))]);
    await openApp();
    await click(screen.getByRole("button", { name: "Steps for “Project”" }));
    for (const step of ["Outline", "Draft"]) {
      await type(screen.getByLabelText("New step"), step);
      await click(within(row("Project")).getByRole("button", { name: "Add" }));
    }
    expect(row("Project").textContent).toContain("0 of 2 steps");
    await click(screen.getByRole("checkbox", { name: /“Outline”/ }));
    expect(row("Project").textContent).toContain("1 of 2 steps");
    await click(screen.getByRole("checkbox", { name: /“Draft”/ }));
    await click(screen.getByRole("button", { name: "Mark done" }));
    expect(screen.getByText("Completed (1)")).toBeTruthy();

    await reopenApp();
    expect(row("Project").textContent).toContain("2 of 2 steps");
  });
});

describe("time estimates", () => {
  it("adds up each day's work and marks a day over 4 hours busy", async () => {
    serveCanvas([canvasAssignment(1, "Paper", at(10, 23)), canvasAssignment(2, "Problem set", at(10, 22))]);
    await openApp();
    expect(screen.getByText("Set ⏱ on assignments to see how busy each day is.")).toBeTruthy();
    await type(screen.getByLabelText("How long “Paper” will take"), "240");
    const strip = () => screen.getByRole("list", { name: "Estimated work per day" });
    expect(strip().textContent).toContain("4h");
    expect(strip().textContent).not.toContain("busy");
    await type(screen.getByLabelText("How long “Problem set” will take"), "60");
    expect(strip().textContent).toContain("5h");
    expect(strip().textContent).toContain("busy");
    // Finishing one takes it off the day.
    await click(checkbox("Problem set"));
    expect(strip().textContent).not.toContain("busy");
  });
});

describe("adding your own", () => {
  async function addAssignment(name: string, day: string, repeatUntil?: string) {
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    await type(screen.getByLabelText("Name"), name);
    await type(screen.getByLabelText("Due date"), day);
    if (repeatUntil) {
      await click(screen.getByRole("checkbox", { name: "Repeats every week" }));
      await type(screen.getByLabelText("Last week it's due"), repeatUntil);
    }
    await click(screen.getByRole("button", { name: "Add assignment" }));
  }

  it("adds a weekly assignment, and deleting one week deletes them all, with Undo", async () => {
    serveCanvas([]);
    await openApp();
    await addAssignment("OWL quiz", "2026-11-10", "2026-12-01");
    expect(screen.getByText("Added “OWL quiz”.")).toBeTruthy();
    expect(section("soon").titles).toEqual(["OWL quiz"]);
    expect(row("OWL quiz").textContent).toContain("added by you · weekly");

    await click(screen.getAllByRole("button", { name: "Delete “OWL quiz” (every week)" })[0]);
    expect(screen.getByText("Deleted “OWL quiz” (every week).")).toBeTruthy();
    expect(screen.queryByText("OWL quiz")).toBeNull();
    expect(screen.getByText("Nothing due. You're all caught up!")).toBeTruthy();

    await click(screen.getByRole("button", { name: "Undo" }));
    expect(section("soon").titles).toEqual(["OWL quiz"]);
  });

  it("works with no Canvas link at all, and updates the Today line", async () => {
    await openApp();
    await addAssignment("Reading", "2026-11-09");
    expect(todayLine()).toContain("1 due today");
  });
});

describe("OWL and CS 124 through the extension", () => {
  it("still checks OWL when the Canvas feed has no assignments in it (like between semesters)", async () => {
    serveCanvas([]);
    saveOwlAssignments([]);
    const owlHomework = { id: "7", course: "chem_202_120268_265938", title: "Due Friday", day: "2026-11-13", time: "21:00", submitted: false, link: "" };
    extension = installFakeExtension({ check: () => ({ owlChecked: true, owlAssignments: [owlHomework] }) });
    await openApp();
    expect(await screen.findByText(/Checked Canvas and OWL for finished work/, {}, { timeout: 3000 })).toBeTruthy();
    expect(section("soon").titles).toEqual(["OWL homework"]);
  });
});

describe("the folded sections under the list", () => {
  it("updates Big events and Class schedule lines as soon as something is added", async () => {
    serveCanvas([{ uid: "event-calendar-9", summary: "Midterm 2 [math_231_120268_260836]", due: at(16, 19) }]);
    await openApp();
    const line = (title: string) => [...document.querySelectorAll(".fold-title")].find((element) => element.textContent === title)!.parentElement!.querySelector(".fold-note")!.textContent;
    expect(line("Big events")).toBe(`1 coming up · next: Midterm 2, ${new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(at(16, 19))}`);
    expect(todayLine()).toContain("Midterm 2");

    await click(screen.getByRole("button", { name: "+ Add event" }));
    await type(screen.getByLabelText("Name"), "Career fair");
    await type(screen.getByLabelText("Date"), "2026-11-11");
    await click(screen.getByRole("button", { name: "Add event" }));
    expect(line("Big events")).toContain("2 coming up · next: Career fair");

    expect(line("Class schedule")).toBe("No classes added yet");
    await click(screen.getByRole("button", { name: "+ Add class time" }));
    await type(screen.getByLabelText("Class"), "MATH 231");
    await click(screen.getByRole("checkbox", { name: "Mon" }));
    await type(screen.getByLabelText("Starts"), "15:00");
    await type(screen.getByLabelText("Ends"), "15:50");
    await click(screen.getByRole("button", { name: "Add class time" }));
    expect(line("Class schedule")).toBe("1 class · 1 today");
    expect(line("Daily tasks")).toContain("1 class today");
  });
});
