// @vitest-environment jsdom
// Search, keyboard shortcuts, and the ☰ More panels, feature by feature: Search finds what was
// just added and opens it, shortcuts work (but not while typing), Layout changes stick, the
// theme's light and dark follow the clock while the app is open, every Guide "Go there" lands
// where the Guide says, and a backup brings everything back (2026-11-08 sweep).

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { FEATURES } from "./guide/features";
import { EMPTY_DAILY_LIST } from "./daily/daily";
import { loadDailyList, saveDailyList } from "./storage";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Monday, November 9, 2026 at 6:58 PM.
const START = new Date(2026, 10, 9, 18, 58);

let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(START);
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
const press = async (key: string, target: Element = document.body) => {
  await act(async () => fireEvent.keyDown(target, { key }));
  await settle();
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const selectedTab = () => screen.getAllByRole("tab").find((tab) => tab.getAttribute("aria-selected") === "true")!.textContent;

async function openApp() {
  await act(async () => {
    render(<App />);
  });
  await settle();
}

async function openPanel(name: RegExp) {
  await click(button(/More/));
  await click(screen.getByRole("menuitem", { name }));
}

describe("🔍 Search", () => {
  it("finds a daily task added a moment ago, and opens where it lives", async () => {
    await openApp();
    await type(screen.getByLabelText("New daily task"), "Water the plants");
    await click(screen.getByLabelText("New daily task").closest("form")!.querySelector("button[type=submit]")!);
    await click(screen.getByRole("tab", { name: /Study/ }));

    await press("/");
    await type(screen.getByRole("searchbox"), "plants");
    const result = screen.getAllByRole("option").find((option) => option.textContent?.includes("Water the plants"))!;
    await click(result);
    expect(selectedTab()).toContain("Assignments");
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("says when nothing matches", async () => {
    await openApp();
    await press("/");
    await type(screen.getByRole("searchbox"), "qwertyzxcv");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(document.querySelector(".search-panel, [role=dialog]")!.textContent).toMatch(/No|Nothing/);
  });
});

describe("keyboard shortcuts", () => {
  it("switches tabs with numbers, opens Add assignment with A and a new note with N", async () => {
    await openApp();
    await press("2");
    expect(selectedTab()).toContain(screen.getAllByRole("tab")[1].textContent!);
    await press("a");
    expect(selectedTab()).toContain("Assignments");
    expect(screen.getByLabelText("Name")).toBeTruthy();
    await press("Escape");
    await press("n");
    expect(selectedTab()).toContain("Study");
    expect(screen.getAllByLabelText(/note text$/)).toHaveLength(1);
  });

  it("does nothing while typing in a box", async () => {
    await openApp();
    const box = screen.getByLabelText("New daily task");
    await press("3", box);
    await press("n", box);
    expect(selectedTab()).toContain("Assignments");
  });

  it("shows and hides the list of shortcuts with ?", async () => {
    await openApp();
    await press("?");
    expect(screen.getByText("Switch tabs (in your tab order)")).toBeTruthy();
    await press("Escape");
    expect(screen.queryByText("Switch tabs (in your tab order)")).toBeNull();
  });
});

describe("⚙️ Layout", () => {
  it("hides and renames tabs, keeps one visible, and remembers it all", async () => {
    await openApp();
    await openPanel(/Layout/);
    await click(screen.getByRole("checkbox", { name: "Show the Weather tab" }));
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent).join()).not.toContain("Weather");
    await type(screen.getByLabelText("Name for the Assignments tab"), "Homework");
    expect(screen.getAllByRole("tab")[0].textContent).toContain("Homework");

    for (const name of ["Email", "Focus", "Study", "Grades"]) await click(screen.getByRole("checkbox", { name: `Show the ${name} tab` }));
    expect((screen.getByRole("checkbox", { name: "Show the Assignments tab" }) as HTMLInputElement).disabled).toBe(true);

    cleanup();
    await openApp();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.getAllByRole("tab")[0].textContent).toContain("Homework");
  });

  it("switches to compact spacing", async () => {
    await openApp();
    await openPanel(/Layout/);
    await click(within(screen.getByRole("radiogroup", { name: "Density" })).getByRole("radio", { name: "Compact" }));
    expect(document.documentElement.dataset.density).toBe("compact");
  });
});

describe("🎨 Theme: light and dark", () => {
  it("turns dark at the chosen time while the app is open, and light again in the morning", async () => {
    await openApp();
    await openPanel(/Theme/);
    await click(screen.getByRole("radio", { name: "Automatic" }));
    await click(screen.getByRole("radio", { name: /Dark from/ }));
    await type(screen.getByLabelText("Dark mode starts at"), "19:00");
    await type(screen.getByLabelText("Dark mode ends at"), "07:00");
    expect(document.documentElement.dataset.mode).toBe("light");
    expect(screen.getByText("Right now the app is light.")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000);
    });
    expect(document.documentElement.dataset.mode).toBe("dark");
    expect(screen.getByText("Right now the app is dark.")).toBeTruthy();
  });

  it("stays dark after a reload when Always dark is picked", async () => {
    await openApp();
    await openPanel(/Theme/);
    await click(screen.getByRole("radio", { name: "Always dark" }));
    cleanup();
    document.documentElement.dataset.mode = "";
    await openApp();
    expect(document.documentElement.dataset.mode).toBe("dark");
  });
});

describe("☰ More", () => {
  // Found by the fresh-eyes test (2026-11-13): Backup stayed open under Health.
  it("opening a panel closes the one already open, and choosing it again closes it", async () => {
    await openApp();
    await openPanel(/Backup/);
    expect(screen.getByRole("heading", { name: /Backup/ })).toBeTruthy();
    await openPanel(/Health/);
    expect(screen.getByRole("heading", { name: /Health/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Backup/ })).toBeNull();
    await openPanel(/Health/);
    expect(screen.queryByRole("heading", { name: /Health/ })).toBeNull();
  });
});

describe("📖 Guide", () => {
  it("“Go there” on every entry lands on the right tab, panel, or section", async () => {
    await openApp();
    const wrong: string[] = [];
    for (const feature of FEATURES.filter((each) => each.goTo)) {
      await openPanel(/Guide/);
      const entry = [...document.querySelectorAll(".guide-feature-name")].find((name) => name.firstChild?.textContent === feature.name)!.closest("li")!;
      const go = within(entry).queryByRole("button", { name: "Go there" });
      if (!go) {
        wrong.push(`${feature.id}: no Go there button`);
        continue;
      }
      await click(go);
      // The scroll happens a moment later.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 60));
      });
      const target = feature.goTo!;
      if (target.tab && !selectedTab().toLowerCase().includes(target.tab === "assignments" ? "assignments" : target.tab)) wrong.push(`${feature.id}: opened ${selectedTab()}`);
      // Signed out of Gmail, the Email tab shows the sign-in screen instead of its sections.
      const signInShown = screen.queryByRole("button", { name: "Sign in with Google" }) !== null;
      if (target.anchor && !signInShown) {
        const element = document.getElementById(target.anchor);
        if (!element) wrong.push(`${feature.id}: no #${target.anchor}`);
        else if (element.closest("details") && !element.closest("details")!.open) wrong.push(`${feature.id}: #${target.anchor} still folded`);
      }
      if (target.panel && target.panel !== "guide" && !document.querySelector(".theme-editor, .search-panel, [role=dialog]")) wrong.push(`${feature.id}: no ${target.panel} panel`);
      // Close any panel it opened before the next one.
      for (const close of screen.queryAllByRole("button", { name: /^(Close|Done)$/ })) await click(close);
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});

describe("💾 Backup", () => {
  it("downloads everything and restores it after the data is gone", async () => {
    let saved = "";
    vi.stubGlobal("URL", { ...URL, createObjectURL: (blob: Blob) => (void blob.text().then((text) => (saved = text)), "blob:backup"), revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await openApp();
    await type(screen.getByLabelText("New daily task"), "Stretch");
    await click(screen.getByLabelText("New daily task").closest("form")!.querySelector("button[type=submit]")!);
    await openPanel(/Backup/);
    await click(button("Download backup"));
    expect(screen.getByRole("status").textContent).toMatch(/^Saved homebase-backup-.+\.json to your Downloads folder\.$/);
    await settle();
    expect(saved).toContain("Stretch");

    saveDailyList(EMPTY_DAILY_LIST);
    expect(loadDailyList().tasks).toEqual([]);
    const file = new File([saved], "homebase-backup.json", { type: "application/json" });
    const input = document.querySelector<HTMLInputElement>(".backup-panel input[type=file]")!;
    await act(async () => fireEvent.change(input, { target: { files: [file] } }));
    await settle();
    expect(screen.queryByRole("alert")?.textContent ?? "").toBe("");
    expect(document.querySelector(".backup-confirm")!.textContent).toContain("Backup from");
    await click(button("Restore this backup"));
    expect(screen.getByText("Restored! Reloading…")).toBeTruthy();
    expect(loadDailyList().tasks.map((task) => task.text)).toEqual(["Stretch"]);
  });
});
