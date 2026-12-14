// @vitest-environment jsdom
// ☰ More → 🩺 Health in the whole app: Canvas loads and failures show up on its Canvas line and in
// its log (without the private feed link), the cloud's check-in turns into a warning when the
// cloud stops, and 🧹 Simplify can hide it (2026-11-10).

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { canvasAssignment, hoursFromNow, serveCanvas } from "./testing/fakeCanvas";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";
import { saveCloud } from "./storage";

const NOW = new Date(2026, 10, 10, 15, 0);
const WORKER = "https://coursework-reminders.example.workers.dev";
let errors: ReturnType<typeof collectConsoleErrors>;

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

async function openApp() {
  await act(async () => {
    render(<App />);
  });
  await settle();
}

async function openHealth() {
  await click(screen.getByRole("button", { name: /More/ }));
  await click(screen.getByRole("menuitem", { name: /Health/ }));
}

const row = (label: string) => [...document.querySelectorAll(".health-row")].find((each) => each.querySelector("strong")?.textContent === label)!;

it("shows Canvas working, then the problem in red when a refresh fails, without keeping the feed link", async () => {
  const canvas = serveCanvas([canvasAssignment(1, "HW 10", hoursFromNow(5)), canvasAssignment(2, "Lab 5", hoursFromNow(30))]);
  await openApp();
  await openHealth();
  expect(row("Canvas").className).toContain("level-ok");
  expect(row("Canvas").textContent).toContain("Loaded 2 assignments · just now");
  // The load is timed (2026-11-11).
  expect(row("Canvas").textContent).toMatch(/took \d+ ms/);
  // Nothing else is set up, so those lines say so instead of showing a problem.
  expect(row("Email").className).toContain("level-off");
  expect(row("Cloud").textContent).toContain("aren't set up");

  canvas.failWith = { status: 404, text: "Canvas said the link at https://canvas.illinois.edu/feeds/calendars/user_abc123.ics doesn't exist." };
  await click(screen.getByRole("button", { name: "Refresh" }));
  expect(row("Canvas").className).toContain("level-error");
  expect(row("Canvas").textContent).toContain("Couldn't load Canvas: Canvas said the link at [link] doesn't exist.");
  const log = document.querySelector(".health-log")!;
  expect(within(log as HTMLElement).getAllByRole("listitem").map((item) => item.className)).toEqual(["level-error", "level-ok"]);
  expect(localStorage.getItem("healthLog")).not.toContain("user_abc123");

  // Only problems hides the successful load.
  await click(screen.getByRole("checkbox", { name: "Only problems" }));
  expect(within(log as HTMLElement).getAllByRole("listitem")).toHaveLength(1);
  await click(screen.getByRole("button", { name: "Clear log" }));
  expect(screen.getByText("No problems recorded. 🎉")).toBeTruthy();
});

it("warns when the app opens if the cloud has stopped, and Dismiss keeps it away until something changes", async () => {
  saveCloud({ url: WORKER, key: "a".repeat(40), connected: true });
  let lastRunAt = NOW.getTime() - 3 * 3_600_000;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === `${WORKER}/status`) return Response.json({ ok: true, lastRunAt, lastSyncAt: 0, lastError: "", canvasCount: 12, gmailReady: true, gmailConnected: true, gmailBroken: false, log: [] });
      if (url.startsWith(WORKER)) return Response.json({ ok: true, version: 0, entries: {} });
      return Response.json({ error: "Not signed in" }, { status: 401 });
    }),
  );
  await openApp();
  const warning = screen.getByRole("alert");
  expect(warning.textContent).toContain("The cloud hasn't run in 3 hours. It should run every 5 minutes.");
  await click(within(warning).getByRole("button", { name: "Open Health" }));
  expect(row("Cloud").className).toContain("level-error");
  await click(within(screen.getByRole("alert")).getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alert")).toBeNull();

  // The cloud runs again: Ask the cloud now turns the line green.
  lastRunAt = NOW.getTime() - 2 * 60_000;
  await click(screen.getByRole("button", { name: "Ask the cloud now" }));
  expect(row("Cloud").className).toContain("level-ok");
  expect(row("Cloud").textContent).toContain("Ran 2m ago, read 12 Canvas assignments");
});

it("can be hidden in 🧹 Simplify, and the Guide still finds it", async () => {
  await openApp();
  await click(screen.getByRole("button", { name: /More/ }));
  await click(screen.getByRole("menuitem", { name: /Simplify/ }));
  await click(screen.getByRole("checkbox", { name: "🩺 Health in ☰ More" }));
  await click(screen.getByRole("button", { name: /More/ }));
  expect(screen.queryByRole("menuitem", { name: /Health/ })).toBeNull();
  await click(screen.getByRole("menuitem", { name: /Guide/ }));
  const entry = [...document.querySelectorAll(".guide-feature-name")].find((name) => name.firstChild?.textContent === "Health log")!.closest("li")!;
  expect(entry.textContent).toMatch(/hidden/i);
});
