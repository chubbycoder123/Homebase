// @vitest-environment jsdom
// 🌐 Sites → Add a website: teaching the app a new class's homework site with three clicks, the way
// Ryan will when he changes classes (and anyone else using the app can).

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { startGuestMode } from "./guest";
import { loadDoneIds, loadSiteItems, loadTaughtSites, saveSiteItems, saveTaughtSites } from "./storage";
import type { FakeExtension } from "./testing/fakeExtension";
import { installFakeExtension, siteDate } from "./testing/fakeExtension";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

const recipe = { item: "li.hw", title: ":scope > a", date: ":scope > i", done: ":scope > b[data-state=\"done\"]", doneText: null };
const physicsItems = [
  { title: "Lab 1", date: siteDate(-1), done: true, link: "https://phys.example.edu/hw/lab1" },
  { title: "Problem set 8", date: siteDate(2), done: false, link: "https://phys.example.edu/hw/8" },
  { title: "Problem set 9", date: siteDate(9), done: false, link: "https://phys.example.edu/hw/9" },
];
let extension: FakeExtension | null = null;
let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  extension?.uninstall();
  extension = null;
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
  return screen.getByRole("region", { name: "Sites" });
}

async function fillAndTeach(panel: HTMLElement, { name = "PHYS 211", url = "https://phys.example.edu/hw", days = "0" } = {}) {
  await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "+ Add a website" })));
  await act(async () => fireEvent.change(within(panel).getByLabelText("Name"), { target: { value: name } }));
  await act(async () => fireEvent.change(within(panel).getByLabelText(/Address of the page/), { target: { value: url } }));
  await act(async () => fireEvent.change(within(panel).getByLabelText(/Due how many days after/), { target: { value: days } }));
  await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Open the site and teach it" })));
}

// Waits for the preview after teaching, then clicks Save site.
async function saveWhenPreviewed() {
  await screen.findByText(/Found \d+ items? on/);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save site" })));
}

describe("teaching the app a new website", () => {
  it("previews what it found, saves the site, and lists its homework in that class with done work checked off", async () => {
    extension = installFakeExtension({ teach: () => ({ recipe, items: physicsItems }) });
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel);

    // A preview before anything is saved.
    expect(await within(panel).findByText(/Found 3 items on PHYS 211/)).toBeTruthy();
    expect(within(panel).getByText(/, 1 done/)).toBeTruthy();
    expect(within(panel).getByText(/Problem set 8 — due/)).toBeTruthy();
    expect(loadTaughtSites()).toEqual([]);
    expect(extension.received.find((message) => message.type === "teach-site")?.url).toBe("https://phys.example.edu/hw");

    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Save site" })));
    expect(within(panel).getByText(/Added PHYS 211/)).toBeTruthy();
    // Its own switch, on, with a Remove button.
    expect((within(panel).getByRole("checkbox", { name: /PHYS 211/ }) as HTMLInputElement).checked).toBe(true);
    expect(within(panel).getByRole("button", { name: "Remove PHYS 211" })).toBeTruthy();

    // On the Assignments tab, in the site's name, and Lab 1 (done on the site) is checked off.
    expect(screen.getByText("Problem set 8")).toBeTruthy();
    expect(screen.getAllByText("PHYS 211").length).toBeGreaterThan(1);
    expect(screen.getByText(/Checked off 1 assignment you finished on PHYS 211/)).toBeTruthy();
    const [site] = loadTaughtSites();
    expect([...loadDoneIds()].some((id) => id.startsWith(`site:${site.id}:lab 1`))).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it("keeps the site and its homework after a reload", async () => {
    extension = installFakeExtension({ teach: () => ({ recipe, items: physicsItems }) });
    await openApp();
    await fillAndTeach(await openSites());
    await saveWhenPreviewed();
    cleanup();
    await openApp();
    expect(screen.getByText("Problem set 8")).toBeTruthy();
    expect(Object.values(loadSiteItems())[0]).toHaveLength(3);
  });

  it("makes a site due days after the date it shows, like CS 124's next-day homework", async () => {
    extension = installFakeExtension({ teach: () => ({ recipe, items: [physicsItems[1], physicsItems[2]] }) });
    await openApp();
    await fillAndTeach(await openSites(), { days: "1" });
    await saveWhenPreviewed();
    expect(loadTaughtSites()[0].dueOffsetDays).toBe(1);
    expect(screen.getByText(/due 1 day after the date shown/)).toBeTruthy();
  });

  it("turns a taught site off and on, and removes it with Undo", async () => {
    extension = installFakeExtension({ teach: () => ({ recipe, items: physicsItems }) });
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel);
    await saveWhenPreviewed();

    await act(async () => fireEvent.click(within(panel).getByRole("checkbox", { name: /PHYS 211/ })));
    expect(screen.queryByText("Problem set 8")).toBeNull();
    await act(async () => fireEvent.click(within(panel).getByRole("checkbox", { name: /PHYS 211/ })));
    expect(screen.getByText("Problem set 8")).toBeTruthy();

    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Remove PHYS 211" })));
    expect(screen.queryByText("Problem set 8")).toBeNull();
    expect(loadTaughtSites()).toEqual([]);
    expect(loadSiteItems()).toEqual({});
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Undo" })));
    expect(loadTaughtSites()).toHaveLength(1);
    expect(within(panel).getByText(/PHYS 211 is back/)).toBeTruthy();
  });

  it("goes back to the form, with what you typed, if you cancel on the site", async () => {
    extension = installFakeExtension({ teach: () => ({ cancelled: true }) });
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel);
    await waitFor(() => expect((within(panel).getByLabelText("Name") as HTMLInputElement).value).toBe("PHYS 211"));
    expect(loadTaughtSites()).toEqual([]);
  });

  it("explains a problem opening the site, and lets you try again", async () => {
    extension = installFakeExtension({ teach: () => ({ error: "Couldn't open that site." }) });
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel);
    expect((await within(panel).findByRole("alert")).textContent).toMatch(/Couldn't open that site/);
    expect(within(panel).getByRole("button", { name: "Open the site and teach it" })).toBeTruthy();
  });

  it("won't save a site whose dates it can't read, and says what to try", async () => {
    extension = installFakeExtension({ teach: () => ({ recipe, items: [{ title: "Essay", date: "Soon", done: false, link: "" }] }) });
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel);
    expect((await within(panel).findByRole("alert")).textContent).toMatch(/couldn't read any of the due dates/);
    expect((within(panel).getByRole("button", { name: "Save site" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("checking taught sites on each load", () => {
  const physics = { id: "phys1", name: "PHYS 211", url: "https://phys.example.edu/hw", recipe, dueOffsetDays: 0 };

  it("asks the extension to read every taught site that's on, and shows what changed", async () => {
    saveTaughtSites([physics, { ...physics, id: "art1", name: "ART 101", url: "https://art.example.edu" }]);
    localStorage.setItem("sitesOff", JSON.stringify(["site:art1"]));
    extension = installFakeExtension({
      check: () => ({ siteResults: { phys1: { items: [...physicsItems, { title: "Problem set 10", date: siteDate(3), done: false, link: "" }] } } }),
    });
    await openApp();
    expect(await screen.findByText("Problem set 10")).toBeTruthy();
    const check = extension.received.find((message) => message.type === "check-submissions");
    expect((check?.taughtSites as { id: string }[]).map((site) => site.id)).toEqual(["phys1"]);
    expect(await screen.findByText(/Checked PHYS 211 for finished work at/)).toBeTruthy();
  });

  it("says which site couldn't be read, and keeps its homework from the last check", async () => {
    saveTaughtSites([physics]);
    saveSiteItems({ phys1: physicsItems });
    extension = installFakeExtension({ check: () => ({ siteResults: { phys1: { error: "Found no assignments there. Are you signed in to that site in Edge?" } } }) });
    await openApp();
    expect(await screen.findByText(/couldn't check PHYS 211: Found no assignments there/)).toBeTruthy();
    expect(screen.getByText("Problem set 8")).toBeTruthy();
  });
});

describe("teaching websites when it can't work", () => {
  it("says the extension is needed (and where to get it) when it isn't installed", async () => {
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel);
    expect((await within(panel).findByRole("alert", {}, { timeout: 5000 })).textContent).toMatch(/needs the Coursework extension 1.6 or newer/);
  });

  it("checks the name and address first, and explains each mistake", async () => {
    await openApp();
    const panel = await openSites();
    await fillAndTeach(panel, { name: "", url: "" });
    expect(within(panel).getByRole("alert").textContent).toMatch(/Give the site a name/);
    await act(async () => fireEvent.change(within(panel).getByLabelText("Name"), { target: { value: "PHYS 211" } }));
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Open the site and teach it" })));
    expect(within(panel).getByRole("alert").textContent).toMatch(/Paste the address/);
    await act(async () => fireEvent.change(within(panel).getByLabelText(/Address of the page/), { target: { value: "phys.example.edu" } }));
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Open the site and teach it" })));
    expect(within(panel).getByRole("alert").textContent).toMatch(/starts with https/);
    await act(async () => fireEvent.change(within(panel).getByLabelText(/Address of the page/), { target: { value: "https://phys.example.edu" } }));
    await act(async () => fireEvent.change(within(panel).getByLabelText(/Due how many days after/), { target: { value: "99" } }));
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Open the site and teach it" })));
    expect(within(panel).getByRole("alert").textContent).toMatch(/from 0 to 14/);
  });

  it("explains that guests can't teach websites", async () => {
    startGuestMode();
    await openApp();
    const panel = await openSites();
    expect(within(panel).getByText(/off in guest mode/)).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "+ Add a website" })).toBeNull();
  });
});
