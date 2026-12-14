// @vitest-environment jsdom
// The Focus tab, feature by feature: the timer counts down, pauses, resets, skips, and finishes
// into a break; finished sessions show in Focus stats (and stay right after midnight); settings
// are checked and remembered; steps of the assignment being worked on can be checked off from the
// timer; blocked sites go to the extension only while focusing; and a running timer doesn't redraw
// the page more than it needs to (2026-11-08 sweep).

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "./focus/blocking";
import { forgetExtensionStatus, NEWEST_EXTENSION_VERSION } from "./focus/extensionStatus";
import { saveManualAssignments } from "./storage";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Monday, November 9, 2026 at 3 PM.
const START = new Date(2026, 10, 9, 15, 0);
const SECOND = 1_000;
const MINUTE = 60 * SECOND;

let errors: ReturnType<typeof collectConsoleErrors>;
// What the app told the extension about focus, newest last.
let focusMessages: { active: boolean; sites: string[] }[];
let commits = 0;

function recordMessages(event: MessageEvent) {
  if (event.data?.source === APP_MESSAGE_SOURCE && event.data.type === "focus") focusMessages.push({ active: event.data.active, sites: event.data.sites });
}

beforeEach(() => {
  forgetExtensionStatus();
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(START);
  setUpTestPage();
  errors = collectConsoleErrors();
  focusMessages = [];
  commits = 0;
  window.addEventListener("message", recordMessages);
});

afterEach(() => {
  window.removeEventListener("message", recordMessages);
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  });
const click = async (element: Element) => {
  await act(async () => fireEvent.click(element));
  await settle();
};
const type = (element: Element, value: string) => act(async () => fireEvent.change(element, { target: { value } }));
const button = (name: string) => screen.getByRole("button", { name });

// Moves the clock forward. Long waits (hours, days) jump straight there and let the app notice,
// instead of running every timer tick along the way.
async function passTime(ms: number) {
  await act(async () => {
    if (ms > 30 * 60_000) {
      vi.setSystemTime(new Date(Date.now() + ms));
      await vi.advanceTimersByTimeAsync(15_000);
    } else {
      await vi.advanceTimersByTimeAsync(ms);
    }
  });
  await settle();
}

async function openFocusTab() {
  await act(async () => {
    render(
      <Profiler id="app" onRender={() => (commits += 1)}>
        <App />
      </Profiler>,
    );
  });
  await settle();
  await click(screen.getByRole("tab", { name: /Focus/ }));
}

const clock = () => document.querySelector(".timer-clock")!.textContent;
const timerLine = () => document.querySelector(".timer-stats")!.textContent;
const phase = () => document.querySelector(".phase-pill")!.textContent;
const foldLine = (title: string) => [...document.querySelectorAll(".fold-title")].find((element) => element.textContent === title)!.parentElement!.querySelector(".fold-note")!.textContent;

describe("the timer", () => {
  it("counts down, shows the time in the tab title, pauses, resumes, and resets", async () => {
    await openFocusTab();
    expect(clock()).toBe("25:00");
    expect(phase()).toBe("Focus · Round 1 of 4");
    await click(button("Start"));
    await passTime(10 * SECOND);
    expect(clock()).toBe("24:50");
    expect(document.title).toBe("24:50 · Focus");

    await click(button("Pause"));
    await passTime(30 * SECOND);
    expect(clock()).toBe("24:50");
    await click(button("Resume"));
    await passTime(5 * SECOND);
    expect(clock()).toBe("24:45");

    await click(button("Reset"));
    expect(clock()).toBe("25:00");
    expect(document.title).toBe("Homebase");
  });

  it("finishes into a short break, counts the session, and shows it in Focus stats", async () => {
    await openFocusTab();
    expect(foldLine("Focus stats")).toBe("No focus time yet today");
    await click(button("Start"));
    await passTime(25 * MINUTE + SECOND);
    expect(phase()).toBe("Short break");
    expect(clock()).toBe("05:00");
    expect(timerLine()).toContain("Sessions completed: 1");
    expect(foldLine("Focus stats")).toBe("25 min today");
    const stats = document.querySelector(".focus-stats")!.textContent;
    expect(stats).toContain("25mtoday");
    expect(stats).toContain("1 day");
  });

  it("doesn't count a skipped session", async () => {
    await openFocusTab();
    await click(button("Start"));
    await passTime(MINUTE);
    await click(button("Skip"));
    expect(phase()).toBe("Short break");
    expect(timerLine()).toContain("Sessions completed: 0");
    expect(foldLine("Focus stats")).toBe("No focus time yet today");
  });

  it("gives a long break after the set number of rounds, and can start the next phase on its own", async () => {
    await openFocusTab();
    const rounds = screen.getByLabelText("Rounds before a long break");
    await type(rounds, "2");
    await act(async () => fireEvent.blur(rounds));
    await type(screen.getByLabelText("Focus (minutes)"), "1");
    await act(async () => fireEvent.blur(screen.getByLabelText("Focus (minutes)")));
    await type(screen.getByLabelText("Short break (minutes)"), "1");
    await act(async () => fireEvent.blur(screen.getByLabelText("Short break (minutes)")));
    await click(screen.getByRole("checkbox", { name: "Start the next phase automatically" }));

    await click(button("Start"));
    await passTime(MINUTE + SECOND);
    expect(phase()).toBe("Short break");
    await passTime(MINUTE + SECOND);
    expect(phase()).toBe("Focus · Round 2 of 2");
    await passTime(MINUTE + SECOND);
    expect(phase()).toBe("Long break");
    expect(timerLine()).toContain("Sessions completed: 2");
    expect(foldLine("Focus stats")).toBe("2 min today");
  });

  it("doesn't redraw the page more than about once a second while counting down", async () => {
    await openFocusTab();
    await click(button("Start"));
    const before = commits;
    // Ten seconds in quarter-second steps, the way the timer itself checks the time.
    for (let step = 0; step < 40; step++) await passTime(250);
    expect(commits - before).toBeLessThanOrEqual(12);
  });
});

describe("settings", () => {
  it("keeps typed lengths within limits, and remembers them", async () => {
    await openFocusTab();
    const focusBox = () => screen.getByLabelText("Focus (minutes)") as HTMLInputElement;
    await type(focusBox(), "500");
    await act(async () => fireEvent.blur(focusBox()));
    expect(focusBox().value).toBe("180");
    expect(clock()).toBe("180:00");

    await type(focusBox(), "");
    await act(async () => fireEvent.blur(focusBox()));
    expect(focusBox().value).toBe("180");

    await click(button("50 / 10"));
    expect(clock()).toBe("50:00");
    expect(document.querySelector(".timer-settings summary")!.textContent).toContain("50 / 10 / 20 min");
    cleanup();
    await openFocusTab();
    expect(clock()).toBe("50:00");
  });

  it("applies new lengths from the next phase while the timer runs", async () => {
    await openFocusTab();
    await click(button("Start"));
    await click(button("50 / 10"));
    expect(screen.getByText("New lengths take effect from the next phase.")).toBeTruthy();
    expect(clock()).toBe("25:00");
  });
});

describe("what you're working on", () => {
  beforeEach(() => {
    saveManualAssignments([{ id: "a1", title: "Essay draft", course: "RHET 105", day: "2026-11-10", time: "", url: "", repeatUntil: "" }]);
  });

  it("shows the assignment and its next step, and checking the last step offers to mark it done", async () => {
    await openFocusTab();
    const select = screen.getByLabelText("What are you working on?") as HTMLSelectElement;
    const option = [...select.options].find((each) => each.textContent?.includes("Essay draft"))!;
    await act(async () => fireEvent.change(select, { target: { value: option.value } }));
    expect(document.querySelector(".timer-task")!.textContent).toContain("Essay draft");

    // Add steps on the Assignments tab, then come back.
    await click(screen.getByRole("tab", { name: /Assignments/ }));
    await click(button("Steps for “Essay draft”"));
    for (const step of ["Outline", "Write"]) {
      await type(screen.getByLabelText("New step"), step);
      await click(screen.getByLabelText("New step").closest("form")!.querySelector("button[type=submit]")!);
    }
    await click(screen.getByRole("tab", { name: /Focus/ }));
    expect(document.querySelector(".focus-step")!.textContent).toContain("Next step (1 of 2): Outline");
    await click(document.querySelector(".focus-step input")!);
    expect(document.querySelector(".focus-step")!.textContent).toContain("Next step (2 of 2): Write");
    await click(document.querySelector(".focus-step input")!);
    await click(button("Mark done"));
    // Done: it's checked off on the Assignments tab and no longer offered here.
    expect([...select.options].some((each) => each.textContent?.includes("Essay draft"))).toBe(false);
    await click(screen.getByRole("tab", { name: /Assignments/ }));
    expect(screen.getByText("Completed (1)")).toBeTruthy();
  });

  it("counts a finished session toward the assignment's class", async () => {
    await openFocusTab();
    const select = screen.getByLabelText("What are you working on?") as HTMLSelectElement;
    await act(async () => fireEvent.change(select, { target: { value: [...select.options].find((each) => each.textContent?.includes("Essay draft"))!.value } }));
    await click(button("Start"));
    await passTime(25 * MINUTE + SECOND);
    expect(screen.getByRole("list", { name: "This week by class" }).textContent).toContain("RHET 105");
  });

  it("remembers a typed-in task", async () => {
    await openFocusTab();
    await act(async () => fireEvent.change(screen.getByLabelText("What are you working on?"), { target: { value: "custom" } }));
    await type(screen.getByLabelText("Type what you're working on"), "Midterm review");
    expect(document.querySelector(".timer-task")!.textContent).toBe("Midterm review");
    cleanup();
    await openFocusTab();
    await act(async () => fireEvent.change(screen.getByLabelText("What are you working on?"), { target: { value: "custom" } }));
    expect((screen.getByLabelText("Type what you're working on") as HTMLInputElement).value).toBe("Midterm review");
  });
});

describe("Focus stats over days", () => {
  it("keeps today's minutes and the streak right after midnight", async () => {
    await openFocusTab();
    await click(button("Start"));
    await passTime(25 * MINUTE + SECOND);
    expect(foldLine("Focus stats")).toBe("25 min today");
    await click(button("Skip"));
    // To 12:01 AM the next day, with the app left open.
    await passTime(8 * 60 * MINUTE + 35 * MINUTE);
    expect(foldLine("Focus stats")).toBe("No focus time yet today");
    expect(document.querySelector(".focus-stats")!.textContent).toContain("streak (focus today to keep it)");
  });
});

describe("blocked sites", () => {
  function extensionSaysHello() {
    window.dispatchEvent(new MessageEvent("message", { data: { source: EXTENSION_MESSAGE_SOURCE, type: "ready", version: NEWEST_EXTENSION_VERSION, sites: null, updatedAt: 0 }, origin: window.location.origin, source: window }));
  }

  it("adds and removes sites, updates the folded line, and refuses the app's own address", async () => {
    await openFocusTab();
    expect(foldLine("Blocked sites")).toBe("1 site blocked during focus");
    await type(screen.getByLabelText("Site to block"), "https://www.Instagram.com/explore");
    await click(document.querySelector(".blocked-card button[type=submit]")!);
    expect(screen.getByText("instagram.com")).toBeTruthy();
    expect(foldLine("Blocked sites")).toBe("2 sites blocked during focus");

    await type(screen.getByLabelText("Site to block"), "workers.dev");
    await click(document.querySelector(".blocked-card button[type=submit]")!);
    expect(screen.getByRole("alert").textContent).toContain("block this app");

    await click(button("Stop blocking youtube.com"));
    expect(foldLine("Blocked sites")).toBe("1 site blocked during focus");
    await click(screen.getByRole("checkbox", { name: /Block these sites during focus/ }));
    expect(foldLine("Blocked sites")).toBe("1 site · blocking is off");
  });

  it("tells the extension to block only while a focus session counts down", async () => {
    await openFocusTab();
    await act(async () => extensionSaysHello());
    expect(screen.getByText("✓ Extension connected")).toBeTruthy();
    await click(button("Start"));
    expect(focusMessages.at(-1)).toEqual({ active: true, sites: ["youtube.com"] });
    expect(screen.getByText("🚫 Blocking youtube.com until this session ends")).toBeTruthy();
    await click(button("Pause"));
    expect(focusMessages.at(-1)?.active).toBe(false);
    await click(button("Resume"));
    await passTime(25 * MINUTE + SECOND);
    // The break is free.
    expect(phase()).toBe("Short break");
    expect(focusMessages.at(-1)?.active).toBe(false);
  });

  it("says when blocking is on but the extension isn't there", async () => {
    await openFocusTab();
    await click(button("Start"));
    expect(screen.getByText(/the blocker extension isn't installed/)).toBeTruthy();
  });
});
