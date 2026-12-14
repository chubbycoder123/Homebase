// @vitest-environment jsdom
// Guest mode: someone else can try the app on Ryan's laptop without seeing or changing his things.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { endGuestMode, isGuest, startGuestMode } from "./guest";
import { loadManualAssignments, saveManualAssignments } from "./storage";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

const soon = new Date(Date.now() + 3 * 86_400_000);
const soonDay = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
const ryans = { id: "r1", title: "Ryan's lab report", course: "CHEM 203", day: soonDay, time: "", url: "", repeatUntil: "" };

beforeEach(() => {
  setUpTestPage();
  collectConsoleErrors();
  // Switching modes reloads the page in a real browser; here the app is opened again instead.
  Object.defineProperty(window, "location", { value: { ...window.location, reload: vi.fn() }, configurable: true });
  saveManualAssignments([ryans]);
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

async function reopenApp() {
  cleanup();
  await openApp();
}

async function chooseFromMore(name: RegExp) {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /More/ })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name })));
}

describe("guest mode", () => {
  it("starts from ☰ More, hides Ryan's assignments, and says so at the top", async () => {
    await openApp();
    expect(screen.getByText("Ryan's lab report")).toBeTruthy();
    await chooseFromMore(/Try as a guest/);
    expect(isGuest()).toBe(true);
    await reopenApp();
    expect(screen.queryByText("Ryan's lab report")).toBeNull();
    expect(screen.getByRole("status", { name: /Guest mode/ }).textContent).toMatch(/your own data is hidden/i);
  });

  it("keeps what a guest adds away from Ryan's data, and erases it when the guest leaves", async () => {
    startGuestMode();
    await openApp();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "+ Add assignment" })));
    await act(async () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Guest's essay" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Due date"), { target: { value: soonDay } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add assignment" })));
    expect(screen.getByText("Guest's essay")).toBeTruthy();

    await chooseFromMore(/Exit guest mode/);
    expect(isGuest()).toBe(false);
    await reopenApp();
    expect(screen.getByText("Ryan's lab report")).toBeTruthy();
    expect(screen.queryByText("Guest's essay")).toBeNull();
    expect(loadManualAssignments()).toEqual([ryans]);

    // The next guest starts fresh.
    startGuestMode();
    await reopenApp();
    expect(screen.queryByText("Guest's essay")).toBeNull();
    endGuestMode();
  });

  it("never uses Ryan's Gmail sign-in, Canvas check, or extension", async () => {
    const posted = vi.spyOn(window, "postMessage");
    startGuestMode();
    await openApp();
    for (const tab of [/Email/, /Focus/, /Study/, /Assignments/]) {
      await act(async () => fireEvent.click(screen.getByRole("tab", { name: tab })));
    }
    await act(async () => fireEvent.click(screen.getByRole("tab", { name: /Email/ })));
    expect(screen.getByText(/Email is off in guest mode/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sign in with Google/ })).toBeNull();
    // No request to the server for Ryan's Gmail sign-in.
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url.includes("/api/google"))).toEqual([]);
    // No messages to the Edge extension (Canvas and OWL checks, blocked sites, focus blocking).
    const toExtension = posted.mock.calls.filter(([message]) => (message as { source?: string })?.source === "coursework-focus");
    expect(toExtension).toEqual([]);
    endGuestMode();
  });

  it("stays in guest mode after a reload, so a refresh doesn't show Ryan's things", async () => {
    startGuestMode();
    await openApp();
    await reopenApp();
    expect(screen.queryByText("Ryan's lab report")).toBeNull();
    endGuestMode();
  });
});
