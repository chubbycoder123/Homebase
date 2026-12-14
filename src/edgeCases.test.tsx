// @vitest-environment jsdom
// Unusual situations that shouldn't break the app: damaged saved data, a browser that won't save,
// messages pretending to be the extension, odd answers from it, very long lists, and taught sites
// in guest mode and backups.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { makeBackup, parseBackup, restoreBackup } from "./backup";
import { requestSubmitted } from "./canvasSubmitted";
import { EXTENSION_MESSAGE_SOURCE } from "./focus/blocking";
import { endGuestMode, startGuestMode } from "./guest";
import { requestTeach } from "./sites/teachSite";
import { loadSiteItems, loadTaughtSites, readSaved, SAVED_KEYS, saveSiteItems, saveTaughtSites, writeSaved } from "./storage";
import storageSource from "./storage.ts?raw";
import { installFakeExtension, siteDate } from "./testing/fakeExtension";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Every name the app saves anything under, read from storage.ts so new ones are covered too.
const ALL_KEYS = [...new Set([...(storageSource as string).matchAll(/_KEY = "([^"]+)"/g)].map((match) => match[1]))];
const recipe = { item: "li", title: ":scope > a", date: ":scope > i", done: null, doneText: null };
const physics = { id: "phys1", name: "PHYS 211", url: "https://phys.example.edu/hw", recipe, dueOffsetDays: 0 };
let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function openApp() {
  await act(async () => {
    render(<App />);
  });
}

const click = (element: Element) => act(async () => fireEvent.click(element));

// Opening every tab and panel takes 2–4 seconds alone, so a busy laptop could go past the usual
// 5-second limit (it did on 2026-11-11, the "half-written JSON" one).
const WALKTHROUGH_MS = 30_000;

// Visits every tab and every ☰ More panel.
async function visitEverything() {
  for (const tab of [/Email/, /Focus/, /Study/, /Assignments/]) await click(screen.getByRole("tab", { name: tab }));
  for (const panel of ["Guide", "Reminders", "Theme", "Layout", "Sites", "Backup"]) {
    await click(screen.getByRole("button", { name: /More/ }));
    await click(screen.getByRole("menuitem", { name: new RegExp(panel) }));
  }
}

// React reports a crash or broken screen as a console error; warnings about test timing aren't problems.
const realErrors = () => errors.mock.calls.filter(([message]) => !String(message).includes("act("));

describe("damaged saved data", () => {
  it("knows every saved name (so this test covers them all)", () => {
    expect(ALL_KEYS.length).toBeGreaterThan(30);
    expect(ALL_KEYS).toEqual(expect.arrayContaining(["taughtSites", "taughtSiteItems", "sitesOff", "doneAssignmentIds"]));
  });

  for (const [label, value] of [
    ["half-written JSON", "{not json"],
    ["the wrong kind of value", "42"],
    ["a list of junk", '[1, "x", null, {"id": 5}]'],
    ["an object of junk", '{"a": {"b": [null]}}'],
  ] as const) {
    it(`opens every tab and panel when every saved value is ${label}`, async () => {
      for (const key of ALL_KEYS) localStorage.setItem(key, value);
      await openApp();
      await visitEverything();
      expect(realErrors()).toEqual([]);
    }, WALKTHROUGH_MS);
  }
});

describe("a browser that won't save", () => {
  it("still adds and shows an assignment when saving fails (storage full)", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    await openApp();
    await click(screen.getByRole("button", { name: "+ Add assignment" }));
    await act(async () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Saved nowhere" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Due date"), { target: { value: siteDate(2).replace(/(\d+)\/(\d+)\/(\d+)/, "$3-$1-$2") } }));
    await click(screen.getByRole("button", { name: "Add assignment" }));
    expect(screen.getByText("Saved nowhere")).toBeTruthy();
    expect(realErrors()).toEqual([]);
  });

  it("opens when the browser blocks storage completely", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    await openApp();
    await visitEverything();
    expect(realErrors()).toEqual([]);
  }, WALKTHROUGH_MS);
});

describe("messages pretending to be the extension", () => {
  const forged = (data: Record<string, unknown>, options: MessageEventInit) => window.dispatchEvent(new MessageEvent("message", { data: { source: EXTENSION_MESSAGE_SOURCE, ...data }, ...options }));

  it("ignores a forged “taught” answer from another website, or with the wrong request", async () => {
    vi.useFakeTimers();
    const answer = requestTeach("https://phys.example.edu/hw");
    const requestId = "not-the-real-one";
    forged({ type: "teach-opening", requestId }, { origin: window.location.origin, source: window });
    forged({ type: "site-taught", requestId, recipe, items: [] }, { origin: "https://evil.example.com", source: window });
    await vi.advanceTimersByTimeAsync(3500);
    expect(await answer).toEqual({ kind: "no-extension" });
  });

  it("ignores forged check answers too, so nobody else can check things off", async () => {
    vi.useFakeTimers();
    const answer = requestSubmitted(undefined, [], [physics]);
    forged({ type: "submissions-checking", requestId: "guess" }, { origin: window.location.origin, source: window });
    forged({ type: "submissions", requestId: "guess", submitted: ["event-assignment-1"] }, { origin: window.location.origin, source: window });
    await vi.advanceTimersByTimeAsync(3500);
    expect(await answer).toEqual({ kind: "no-extension" });
  });
});

describe("odd answers from the extension", () => {
  it("shrugs off garbage results for taught sites", async () => {
    saveTaughtSites([physics]);
    const extension = installFakeExtension({ check: () => ({ siteResults: { phys1: { items: "not a list" }, other: { items: [] } }, owlAssignments: "x", cs124Homework: [null, 5] }) });
    await openApp();
    await screen.findByText(/Checked/);
    expect(realErrors()).toEqual([]);
    // Garbage isn't a reading of the site, so nothing saved for it changes.
    expect(loadSiteItems()).toEqual({});
    extension.uninstall();
  });

  it("shrugs off a taught answer with a broken recipe", async () => {
    const extension = installFakeExtension({ teach: () => ({ recipe: { item: 5 }, items: [] }) });
    await openApp();
    await click(screen.getByRole("button", { name: /More/ }));
    await click(screen.getByRole("menuitem", { name: /Sites/ }));
    const panel = screen.getByRole("region", { name: "Sites" });
    await click(within(panel).getByRole("button", { name: "+ Add a website" }));
    await act(async () => fireEvent.change(within(panel).getByLabelText("Name"), { target: { value: "PHYS" } }));
    await act(async () => fireEvent.change(within(panel).getByLabelText(/Address of the page/), { target: { value: "https://phys.example.edu" } }));
    await click(within(panel).getByRole("button", { name: "Open the site and teach it" }));
    expect((await within(panel).findByRole("alert")).textContent).toMatch(/couldn't use/);
    expect(loadTaughtSites()).toEqual([]);
    extension.uninstall();
  });
});

describe("big and unusual lists", () => {
  it("handles a taught site with 500 items, odd names, and repeats", async () => {
    saveTaughtSites([physics]);
    const items = Array.from({ length: 500 }, (_, index) => ({ title: index % 2 ? `📝 Tâche ${index} <b>bold?</b>` : `Problem ${index % 50}`, date: siteDate((index % 20) - 5), done: index % 3 === 0, link: "" }));
    saveSiteItems({ phys1: items });
    const started = performance.now();
    await openApp();
    expect(performance.now() - started).toBeLessThan(5000);
    // Text from a site is shown as text, never run as page code.
    expect(screen.getAllByText(/<b>bold\?<\/b>/).length).toBeGreaterThan(0);
    expect([...document.querySelectorAll("b")].some((element) => element.textContent === "bold?")).toBe(false);
    expect(screen.getAllByText(/Tâche/).length).toBeGreaterThan(0);
    expect(realErrors()).toEqual([]);
  }, WALKTHROUGH_MS);
});

describe("taught sites, guests, and backups", () => {
  it("never shows a guest the owner's taught sites or their homework, and brings them back after", async () => {
    saveTaughtSites([physics]);
    saveSiteItems({ phys1: [{ title: "Owner's lab", date: siteDate(2), done: false, link: "" }] });
    startGuestMode();
    await openApp();
    expect(screen.queryByText("Owner's lab")).toBeNull();
    expect(loadTaughtSites()).toEqual([]);
    endGuestMode();
    cleanup();
    await openApp();
    expect(screen.getByText("Owner's lab")).toBeTruthy();
  });

  it("includes taught sites and which sites are off in a backup, and restores them", () => {
    saveTaughtSites([physics]);
    localStorage.setItem("sitesOff", JSON.stringify(["cs124"]));
    const backup = makeBackup(SAVED_KEYS, readSaved, new Date());
    localStorage.clear();
    const parsed = parseBackup(JSON.stringify(backup), SAVED_KEYS);
    if (typeof parsed === "string") throw new Error(parsed);
    expect(restoreBackup(parsed, SAVED_KEYS, readSaved, writeSaved)).toBe(true);
    expect(loadTaughtSites()).toEqual([physics]);
    expect(localStorage.getItem("sitesOff")).toBe('["cs124"]');
  });
});
