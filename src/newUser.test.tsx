// @vitest-environment jsdom
// Tests that act like someone opening the app for the first time, who only knows what's on the
// screen: nothing should be blank or unlabeled, mistakes should be explained, and careless
// clicking shouldn't break anything.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeExtension, siteDate } from "./testing/fakeExtension";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

beforeEach(setUpTestPage);

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function openApp() {
  const errors = collectConsoleErrors();
  await act(async () => {
    render(<App />);
  });
  return errors;
}

const click = (element: Element) => act(async () => fireEvent.click(element));
const type = (element: Element, value: string) => act(async () => fireEvent.change(element, { target: { value } }));
const openTab = (name: RegExp) => click(screen.getByRole("tab", { name }));
const visiblePanel = () => screen.getAllByRole("tabpanel").find((panel) => !panel.hidden)!;

async function openMorePanel(name: string) {
  await click(screen.getByRole("button", { name: /More/ }));
  await click(screen.getByRole("menuitem", { name: new RegExp(name) }));
}

// The name a screen reader would read for a control, the way a newcomer would see or hear it.
function accessibleName(element: HTMLElement): string {
  const labelledBy = element.getAttribute("aria-labelledby");
  const fromLabels = "labels" in element ? [...((element as HTMLInputElement).labels ?? [])].map((label) => label.textContent ?? "").join(" ") : "";
  return [
    element.getAttribute("aria-label"),
    labelledBy ? labelledBy.split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ") : "",
    fromLabels,
    element.tagName === "BUTTON" ? element.textContent : "",
    element.getAttribute("title"),
  ]
    .join(" ")
    .trim();
}

function unnamedControls(): string[] {
  // Controls hidden on purpose (like the file picker behind the photo button) aren't counted.
  const controls = [...document.querySelectorAll<HTMLElement>("button, input:not([type=hidden]), textarea, select, [role=tab], [role=menuitem], [role=option]")].filter(
    (control) => !control.closest("[aria-hidden=true]"),
  );
  return controls.filter((control) => accessibleName(control) === "").map((control) => control.outerHTML.slice(0, 120));
}

describe("a first visit with no data", () => {
  it("explains what to do on every tab instead of showing an empty screen", async () => {
    await openApp();
    expect(visiblePanel().textContent).toMatch(/Canvas calendar feed link/);
    expect(screen.getByRole("button", { name: "+ Add assignment" })).toBeTruthy();

    await openTab(/Email/);
    expect(visiblePanel().textContent).toMatch(/Sign in with Google/);

    await openTab(/Focus/);
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(visiblePanel().textContent).toMatch(/working on/i);

    await openTab(/Study/);
    // With no decks yet, the flashcard maker starts open so the first step is right there.
    expect(screen.getByLabelText("Make flashcards from your notes")).toBeTruthy();
  });

  it("isn't overwhelming: side sections start folded, and the top bar has just Search and More", async () => {
    await openApp();
    const folds = [...document.querySelectorAll<HTMLDetailsElement>("details.fold")];
    const openFolds = folds.filter((fold) => fold.open).map((fold) => fold.querySelector("summary")?.textContent);
    // Only the flashcard maker, since there's nothing else on the Study tab yet.
    expect(openFolds).toEqual(["Hide make flashcards"]);
    const header = document.querySelector(".header-buttons")!;
    expect([...header.querySelectorAll(":scope > button, :scope > .more-menu > button")].map((button) => button.textContent?.trim())).toEqual(["🔍 Search", "☰ More"]);
  });
});

describe("every control says what it is", () => {
  it("names every button and labels every box on every tab", async () => {
    await openApp();
    const problems: string[] = [];
    for (const tab of [/Assignments/, /Email/, /Focus/, /Study/]) {
      await openTab(tab);
      // Opening the side sections shows the controls inside them too.
      document.querySelectorAll<HTMLDetailsElement>("details.fold").forEach((fold) => (fold.open = true));
      problems.push(...unnamedControls());
    }
    await openTab(/Assignments/);
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    problems.push(...unnamedControls());
    expect([...new Set(problems)]).toEqual([]);
  });

  it("names every button and labels every box in every ☰ More panel", async () => {
    await openApp();
    const problems: string[] = [];
    for (const name of ["Guide", "Reminders", "Theme", "Layout", "Simplify", "Sites", "Backup", "Health"]) {
      await openMorePanel(name);
      problems.push(...unnamedControls());
    }
    // And the form for teaching a website (opening a panel closes the one before, so Sites again).
    await openMorePanel("Sites");
    await click(screen.getByRole("button", { name: "+ Add a website" }));
    problems.push(...unnamedControls());
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe("mistakes get a clear message", () => {
  async function tryToAdd(fields: { name?: string; date?: string }) {
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    if (fields.name !== undefined) await type(screen.getByLabelText("Name"), fields.name);
    if (fields.date !== undefined) await type(screen.getByLabelText("Due date"), fields.date);
    await click(screen.getByRole("button", { name: "Add assignment" }));
  }

  it("explains a missing name or date when adding an assignment", async () => {
    await openApp();
    await tryToAdd({});
    expect(screen.getByText("Give the assignment a name.")).toBeTruthy();
    await type(screen.getByLabelText("Name"), "Essay draft");
    await click(screen.getByRole("button", { name: "Add assignment" }));
    expect(screen.getByText("Pick the due date.")).toBeTruthy();
  });

  it("explains why an assignment due long ago wasn't added", async () => {
    await openApp();
    await tryToAdd({ name: "Old worksheet", date: "2020-01-15" });
    expect(screen.queryByRole("checkbox", { name: /Old worksheet/ })).toBeNull();
    expect(visiblePanel().textContent).toMatch(/week|past|ago/i);
  });

  it("explains a link that isn't a Canvas calendar feed", async () => {
    await openApp();
    await type(screen.getByLabelText("Your Canvas calendar feed link"), "https://www.google.com");
    await click(screen.getByRole("button", { name: "Show my assignments" }));
    expect(visiblePanel().textContent).toMatch(/Canvas/);
    // Announced to screen readers, like the other forms' error messages.
    expect(screen.getByRole("alert").textContent).toMatch(/doesn.t look like a Canvas calendar feed link/);
  });

  it("explains when pasted notes have nothing to turn into flashcards", async () => {
    await openApp();
    await openTab(/Study/);
    await type(screen.getByLabelText("Make flashcards from your notes"), "Remember to study chapter 5 this weekend");
    await click(screen.getByRole("button", { name: "Make flashcards" }));
    expect(visiblePanel().textContent).toMatch(/no (flash)?cards|couldn.t find|definition/i);
  });
});

describe("careless clicking doesn't break anything", () => {
  it("adds one assignment even if Add is clicked twice quickly", async () => {
    await openApp();
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    await type(screen.getByLabelText("Name"), "Reading quiz");
    const soon = new Date(Date.now() + 2 * 86_400_000);
    await type(screen.getByLabelText("Due date"), `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`);
    const add = screen.getByRole("button", { name: "Add assignment" });
    await act(async () => {
      fireEvent.click(add);
      fireEvent.click(add);
    });
    expect(screen.getAllByRole("checkbox", { name: /Reading quiz/ })).toHaveLength(1);
  });

  it("survives switching tabs halfway through a form and coming back", async () => {
    const errors = await openApp();
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    await type(screen.getByLabelText("Name"), "Half-typed");
    await openTab(/Email/);
    await openTab(/Study/);
    await openTab(/Assignments/);
    expect(visiblePanel().textContent?.length).toBeGreaterThan(20);
    expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
  });

  it("closes Search and the More menu with Escape", async () => {
    await openApp();
    await click(screen.getByRole("button", { name: /Search/ }));
    await act(async () => fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" }));
    expect(screen.queryByRole("searchbox")).toBeNull();
    await click(screen.getByRole("button", { name: /More/ }));
    await act(async () => fireEvent.keyDown(document, { key: "Escape" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("a newcomer teaching their first website", () => {
  const sitesPanel = () => screen.getByRole("region", { name: "Sites" });

  it("finds it by searching, and the panel says what it's for before anything is clicked", async () => {
    await openApp();
    await click(screen.getByRole("button", { name: /Search/ }));
    await type(screen.getByRole("searchbox"), "website");
    await click(screen.getByRole("option", { name: /Add a website/ }));
    const text = sitesPanel().textContent ?? "";
    expect(text).toMatch(/checks these sites for homework every time you click Refresh/);
    expect(text).toMatch(/Turn one off when you no longer need it/);
    expect(text).toMatch(/signed in to that site in Edge/);
  });

  it("says what will happen next before opening the site", async () => {
    await openApp();
    await openMorePanel("Sites");
    await click(screen.getByRole("button", { name: "+ Add a website" }));
    expect(sitesPanel().textContent).toMatch(/opens in a new tab with a bar at the top/);
    // The days box starts at 0, which the label explains.
    expect((screen.getByLabelText(/0 means on that day/) as HTMLInputElement).value).toBe("0");
  });

  it("works without Canvas: a site's homework shows up even with no Canvas link", async () => {
    const extension = installFakeExtension({
      teach: () => ({ recipe: { item: "li", title: ":scope > a", date: ":scope > i", done: null, doneText: null }, items: [{ title: "Sketchbook 4", date: siteDate(3), done: false, link: "" }] }),
    });
    await openApp();
    await openMorePanel("Sites");
    await click(screen.getByRole("button", { name: "+ Add a website" }));
    await type(screen.getByLabelText("Name"), "ART 101");
    await type(screen.getByLabelText(/Address of the page/), "https://art.example.edu/assignments");
    await click(screen.getByRole("button", { name: "Open the site and teach it" }));
    await screen.findByText(/Found 1 item on ART 101/);
    await click(screen.getByRole("button", { name: "Save site" }));
    expect(screen.getByText("Sketchbook 4")).toBeTruthy();
    extension.uninstall();
  });

  it("opens the site once even if the teach button is clicked twice quickly", async () => {
    const extension = installFakeExtension({ teach: () => ({ cancelled: true }) });
    await openApp();
    await openMorePanel("Sites");
    await click(screen.getByRole("button", { name: "+ Add a website" }));
    await type(screen.getByLabelText("Name"), "ART 101");
    await type(screen.getByLabelText(/Address of the page/), "https://art.example.edu/assignments");
    const teach = screen.getByRole("button", { name: "Open the site and teach it" });
    await act(async () => {
      fireEvent.click(teach);
      fireEvent.click(teach);
    });
    expect(extension.received.filter((message) => message.type === "teach-site")).toHaveLength(1);
    extension.uninstall();
  });
});
