// @vitest-environment jsdom
// The whole app on a test page: every tab and panel opens without crashing, and Search reaches
// features. The test page has no Canvas, Gmail, or extension, like a first-time visitor.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { TAB_IDS } from "./layout/tabs";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

beforeEach(setUpTestPage);

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderApp() {
  const errors = collectConsoleErrors();
  render(<App />);
  return errors;
}

describe("the app on a first visit", () => {
  it("opens every tab without crashing", async () => {
    const errors = renderApp();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(TAB_IDS.length);
    for (const tab of tabs) {
      await act(async () => fireEvent.click(tab));
      expect(tab.getAttribute("aria-selected")).toBe("true");
      const panel = screen.getAllByRole("tabpanel").find((each) => !each.hidden)!;
      expect(panel.textContent?.length).toBeGreaterThan(20);
    }
    // React reports crashes and broken renders as console errors.
    expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
  });

  it("opens every panel in ☰ More", async () => {
    renderApp();
    for (const name of ["Guide", "Reminders", "Theme", "Layout", "Backup"]) {
      await act(async () => fireEvent.click(screen.getByRole("button", { name: /More/ })));
      await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(name) })));
      // Each panel has its own heading.
      expect(screen.getAllByRole("heading", { name: new RegExp(name, "i") }).length, name).toBeGreaterThan(0);
    }
  });

  it("finds a feature in 🔍 Search and opens where it lives", async () => {
    renderApp();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Search/ })));
    const box = screen.getByRole("searchbox");
    await act(async () => fireEvent.change(box, { target: { value: "backup" } }));
    // Results are options in a list, so screen readers announce them as choices.
    const result = screen.getAllByRole("option").find((option) => option.textContent?.startsWith("Backup and restore"))!;
    await act(async () => fireEvent.click(result));
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getAllByRole("heading", { name: /Backup/ }).length).toBeGreaterThan(0);
  });

  it("shows every Guide entry in the Guide panel", async () => {
    renderApp();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /More/ })));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Guide/ })));
    const { FEATURES } = await import("./guide/features");
    const guide = screen.getAllByRole("heading", { name: /Guide/ })[0].closest("section, div")!;
    for (const feature of FEATURES) {
      expect(within(guide.parentElement!).getAllByText(feature.name, { exact: false }).length, feature.name).toBeGreaterThan(0);
    }
  });
});

describe("the main thing on each tab", () => {
  // A date a few days from now, as the date box wants it.
  const soon = () => {
    const day = new Date(Date.now() + 3 * 86_400_000);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  };

  it("adds an assignment, checks it off with Undo, and deletes it", async () => {
    renderApp();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "+ Add assignment" })));
    await act(async () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Lab report 6" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Class"), { target: { value: "CHEM 203" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Due date"), { target: { value: soon() } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add assignment" })));
    expect(screen.getByText("Lab report 6")).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Mark “Lab report 6” as done" })));
    expect(screen.getByText(/Marked “Lab report 6” as done/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect(screen.getByRole("checkbox", { name: "Mark “Lab report 6” as done" })).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete “Lab report 6”" })));
    expect(screen.queryByRole("checkbox", { name: /Lab report 6/ })).toBeNull();
    expect(screen.getByText(/Deleted “Lab report 6”/)).toBeTruthy();
  });

  it("keeps an added assignment after the app is opened again", async () => {
    renderApp();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "+ Add assignment" })));
    await act(async () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Problem set 9" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Due date"), { target: { value: soon() } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add assignment" })));
    cleanup();
    renderApp();
    expect(screen.getByText("Problem set 9")).toBeTruthy();
  });

  it("turns pasted notes into flashcards on the Study tab", async () => {
    renderApp();
    await act(async () => fireEvent.click(screen.getByRole("tab", { name: /Study/ })));
    await act(async () => fireEvent.change(screen.getByLabelText("Make flashcards from your notes"), { target: { value: "Osmosis: water moving across a membrane\nMolarity - moles per liter" } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Make flashcards" })));
    expect(screen.getByText(/2 cards/)).toBeTruthy();
    expect(screen.getByText("Osmosis")).toBeTruthy();
  });

  it("starts and pauses the focus timer", async () => {
    renderApp();
    await act(async () => fireEvent.click(screen.getByRole("tab", { name: /Focus/ })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Start" })));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Pause" })));
    expect(screen.getAllByRole("button", { name: /Start|Resume/ }).length).toBeGreaterThan(0);
  });
});
