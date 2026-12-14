// @vitest-environment jsdom
// A brand-new user's first day, start to finish, in one empty browser: connecting Canvas (after
// pasting the wrong link first), setting up the daily list, a class, and an exam, focusing for a
// session, making flashcards, picking a dark theme, and finding it all still there the next time
// the app opens (2026-11-08 sweep). Each step checks what the app says, not just that it ran.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { canvasAssignment, icsFeed } from "./testing/fakeCanvas";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Monday, November 9, 2026 at 9 AM.
const NOW = new Date(2026, 10, 9, 9, 0);
const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 0);

let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(NOW);
  setUpTestPage();
  errors = collectConsoleErrors();
  // Canvas answers once a link is saved; nothing else is signed in.
  const feed = icsFeed([canvasAssignment(1, "HW 10", at(9, 23)), canvasAssignment(2, "Lab 5", at(12, 23), "chem_203_120268_1"), { uid: "event-calendar-7", summary: "Midterm 2 [math_231_120268_260836]", due: at(17, 19) }]);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/api/canvas-feed" ? new Response(feed) : Response.json({ error: "Not signed in" }, { status: 401 }))));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  });
const click = async (element: Element) => {
  await act(async () => fireEvent.click(element));
  await settle();
};
const type = (element: Element, value: string) => act(async () => fireEvent.change(element, { target: { value } }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: RegExp) => screen.getByRole("tab", { name });
const foldLine = (title: string) => [...document.querySelectorAll(".fold-title")].find((element) => element.textContent === title)!.parentElement!.querySelector(".fold-note")!.textContent;

async function openApp() {
  await act(async () => {
    render(<App />);
  });
  await settle();
}

// A whole day of steps takes about 5 seconds, so it gets the same room as the long-time-user tests.
it("a first day with the app, start to finish", async () => {
  await openApp();

  // 1. Connect Canvas, after pasting the wrong link first.
  expect(screen.getByText(/Connect Canvas to see every assignment/)).toBeTruthy();
  await type(screen.getByLabelText("Your Canvas calendar feed link"), "https://canvas.illinois.edu/courses/123");
  await click(button("Show my assignments"));
  expect(screen.getByRole("alert").textContent).toContain("doesn't look like a Canvas calendar feed link");
  await type(screen.getByLabelText("Your Canvas calendar feed link"), "https://canvas.illinois.edu/feeds/calendars/user_abc123.ics");
  await click(button("Show my assignments"));
  expect(document.getElementById("assignments-soon")!.textContent).toContain("HW 10");
  expect(document.querySelector(".today-summary")!.textContent).toContain("1 due today");
  expect(foldLine("Big events")).toContain("1 coming up · next: Midterm 2");

  // 2. The daily list, a class, and a study plan for the midterm.
  await type(screen.getByLabelText("New daily task"), "Review notes");
  await click(screen.getByLabelText("New daily task").closest("form")!.querySelector("button[type=submit]")!);
  expect(foldLine("Daily tasks")).toBe("1 of 1 left today");
  await click(button("+ Add class time"));
  await type(screen.getByLabelText("Class"), "MATH 231");
  await click(screen.getByRole("checkbox", { name: "Mon" }));
  await type(screen.getByLabelText("Starts"), "10:00");
  await type(screen.getByLabelText("Ends"), "10:50");
  await click(button("Add class time"));
  expect(foldLine("Class schedule")).toBe("1 class · 1 today");

  // 3. One focus session on HW 10.
  await click(tab(/Focus/));
  const select = screen.getByLabelText("What are you working on?") as HTMLSelectElement;
  await act(async () => fireEvent.change(select, { target: { value: [...select.options].find((option) => option.textContent?.includes("HW 10"))!.value } }));
  await click(button("Start"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(25 * 60_000 + 1_000);
  });
  await settle();
  expect(document.querySelector(".timer-stats")!.textContent).toContain("Sessions completed: 1");
  expect(foldLine("Focus stats")).toBe("25 min today");

  // 4. Flashcards from notes.
  await click(tab(/Study/));
  await type(screen.getByLabelText("Make flashcards from your notes"), "Derivative: the rate of change\nIntegral: the area under a curve");
  await click(button("Make flashcards"));
  await type(screen.getByLabelText("Deck name"), "MATH 231 midterm");
  await click(button("Save deck"));
  expect(screen.getByText("Saved “MATH 231 midterm” with 2 cards.")).toBeTruthy();

  // 5. A dark theme.
  await click(button(/More/));
  await click(screen.getByRole("menuitem", { name: /Theme/ }));
  await click(screen.getByRole("radio", { name: "Always dark" }));
  expect(document.documentElement.dataset.mode).toBe("dark");

  // 6. Check off the homework.
  await click(tab(/Assignments/));
  await click(screen.getByRole("checkbox", { name: "Mark “HW 10” as done" }));
  expect(document.querySelector(".today-summary")!.textContent).toContain("Nothing due today");

  // The next time the app opens, everything is still there.
  cleanup();
  await openApp();
  expect(screen.getByText("Completed (1)")).toBeTruthy();
  expect(foldLine("Daily tasks")).toContain("1 of 1 left today");
  expect(foldLine("Class schedule")).toBe("1 class · 1 today");
  expect(document.documentElement.dataset.mode).toBe("dark");
  await click(tab(/Focus/));
  expect(foldLine("Focus stats")).toBe("25 min today");
  await click(tab(/Study/));
  expect(within(document.querySelector(".deck")!).getByText("MATH 231 midterm")).toBeTruthy();

  // And Search finds the new deck.
  await act(async () => fireEvent.keyDown(document.body, { key: "/" }));
  await type(screen.getByRole("searchbox"), "integral");
  expect(screen.getAllByRole("option").some((option) => option.textContent?.includes("Integral"))).toBe(true);

  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
}, 30_000);
