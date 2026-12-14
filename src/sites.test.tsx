// @vitest-environment jsdom
// ☰ More → 🌐 Sites: turning off a homework site you no longer need hides its assignments, and
// stays off after a reload, until it's turned back on.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { loadSitesOff, saveCs124Homework, saveOwlAssignments } from "./storage";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

const soon = new Date(Date.now() + 2 * 86_400_000);
const soonDay = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;

beforeEach(() => {
  setUpTestPage();
  collectConsoleErrors();
  saveOwlAssignments([{ id: "1", course: "chem_202_120268_265938", title: "Due Friday", day: soonDay, time: "21:00", submitted: false, link: "" }]);
  saveCs124Homework([{ id: "fall2026-java-trees", title: "Trees", lessonDay: soonDay, done: false, link: "https://www.cs124.org/lessons" }]);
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

async function openSites() {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /More/ })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Sites/ })));
}

describe("🌐 Sites", () => {
  it("hides a turned-off site's homework, keeps it off after a reload, and brings it back", async () => {
    await openApp();
    expect(screen.getByText("OWL homework")).toBeTruthy();
    expect(screen.getByText("Homework: Trees")).toBeTruthy();

    await openSites();
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /Cengage OWL/ })));
    expect(screen.queryByText("OWL homework")).toBeNull();
    // Only the site that was turned off.
    expect(screen.getByText("Homework: Trees")).toBeTruthy();
    expect(loadSitesOff()).toEqual(new Set(["owl"]));

    cleanup();
    await openApp();
    expect(screen.queryByText("OWL homework")).toBeNull();

    await openSites();
    const owlSwitch = screen.getByRole("checkbox", { name: /Cengage OWL/ }) as HTMLInputElement;
    expect(owlSwitch.checked).toBe(false);
    await act(async () => fireEvent.click(owlSwitch));
    expect(screen.getByText("OWL homework")).toBeTruthy();
  });
});
