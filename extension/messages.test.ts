// @vitest-environment jsdom
// How messages travel between the app, the extension, and a website being taught: the extension
// only listens to the app's own page, skips sites that are turned off, and hands a finished
// teaching back to the app's tab.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./canvas.js", () => ({ CanvasError: class extends Error {}, fetchSubmitted: vi.fn(async () => ["event-assignment-1"]) }));
vi.mock("./owl.js", () => ({ OwlError: class extends Error {}, fetchOwlAssignments: vi.fn(async () => []) }));
vi.mock("./cs124.js", () => ({ Cs124Error: class extends Error {}, fetchCs124Homework: vi.fn(async () => []) }));
vi.mock("./sites.js", () => ({ SiteError: class extends Error {}, readSites: vi.fn(async () => ({ phys: { items: [] } })), startTeaching: vi.fn(async () => 42) }));

// A stand-in for the parts of Edge's extension API these scripts use.
function fakeChrome() {
  const stored: Record<string, unknown> = {};
  const listeners = { message: [] as ((...args: unknown[]) => unknown)[], changed: [] as ((...args: unknown[]) => unknown)[] };
  return {
    stored,
    listeners,
    runtime: {
      onMessage: { addListener: (listener: (...args: unknown[]) => unknown) => listeners.message.push(listener) },
      onStartup: { addListener: vi.fn() },
      onInstalled: { addListener: vi.fn() },
      sendMessage: vi.fn(async () => ({})),
      getURL: (path: string) => `chrome-extension://abc/${path}`,
      getManifest: () => ({ version: "1.8.0" }),
    },
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: stored[key] })),
        set: vi.fn(async (values: Record<string, unknown>) => {
          const changes = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { newValue: value }]));
          Object.assign(stored, values);
          listeners.changed.forEach((listener) => listener(changes, "local"));
        }),
      },
      onChanged: { addListener: (listener: (...args: unknown[]) => unknown) => listeners.changed.push(listener) },
    },
    alarms: { onAlarm: { addListener: vi.fn() }, clear: vi.fn(), create: vi.fn() },
    tabs: { remove: vi.fn(async () => {}), update: vi.fn(async () => {}), query: vi.fn(async () => []) },
    declarativeNetRequest: { getDynamicRules: vi.fn(async () => []), updateDynamicRules: vi.fn() },
  };
}

let chrome: ReturnType<typeof fakeChrome>;

beforeEach(() => {
  vi.resetModules();
  chrome = fakeChrome();
  vi.stubGlobal("chrome", chrome);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Sends a message to the background script the way Edge does, and gets its reply.
async function ask(message: Record<string, unknown>, sender: Record<string, unknown> = {}) {
  return new Promise<Record<string, unknown> | undefined>((resolve) => {
    const keepsOpen = chrome.listeners.message[0](message, sender, resolve);
    if (keepsOpen !== true) resolve(undefined);
  });
}

describe("the background script", () => {
  it("skips the sites the app turned off, and reads the taught sites it sent", async () => {
    // @ts-expect-error The extension is plain JavaScript with no type declarations.
    await import("./background.js");
    const owl = (await import("./owl.js")).fetchOwlAssignments;
    const cs124 = (await import("./cs124.js")).fetchCs124Homework;
    const { readSites } = await import("./sites.js");
    const taught = [{ id: "phys", url: "https://phys.example.edu", recipe: {} }];
    const answer = await ask({ type: "check-submissions", skip: ["owl"], sites: taught });
    expect(owl).not.toHaveBeenCalled();
    expect(cs124).toHaveBeenCalled();
    expect(readSites).toHaveBeenCalledWith(taught);
    expect(answer).toEqual({ submitted: ["event-assignment-1"], cs124Homework: [], siteResults: { phys: { items: [] } } });
  });

  it("opens a site for teaching, then hands what was taught to the app's tab and closes the site", async () => {
    // @ts-expect-error The extension is plain JavaScript with no type declarations.
    await import("./background.js");
    expect(await ask({ type: "teach-site", requestId: "r1", url: "https://phys.example.edu" }, { tab: { id: 7 } })).toEqual({ started: true });
    expect(chrome.stored.teaching).toEqual({ 42: { requestId: "r1", appTabId: 7 } });

    await ask({ type: "site-taught", recipe: { item: "li" }, items: [{ title: "Lab" }] }, { tab: { id: 42 } });
    await vi.waitFor(() => expect(chrome.tabs.remove).toHaveBeenCalledWith(42));
    expect(chrome.stored.taughtSite).toMatchObject({ requestId: "r1", cancelled: false, recipe: { item: "li" }, items: [{ title: "Lab" }] });
    expect(chrome.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(chrome.stored.teaching).toEqual({});
  });

  it("ignores a “taught” message from a tab it didn't open for teaching", async () => {
    // @ts-expect-error The extension is plain JavaScript with no type declarations.
    await import("./background.js");
    await ask({ type: "site-taught", recipe: { item: "li" }, items: [] }, { tab: { id: 99 } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(chrome.stored.taughtSite).toBeUndefined();
    expect(chrome.tabs.remove).not.toHaveBeenCalled();
  });
});

describe("the helper script on the app's page", () => {
  const appMessage = (data: Record<string, unknown>, options: MessageEventInit = {}) =>
    window.dispatchEvent(new MessageEvent("message", { data: { source: "coursework-focus", ...data }, origin: window.location.origin, source: window, ...options }));

  it("passes the app's requests on, but not messages from other websites or frames", async () => {
    // @ts-expect-error The extension is plain JavaScript with no type declarations.
    await import("./content.js");
    appMessage({ type: "teach-site", requestId: "r1", url: "https://phys.example.edu" }, { origin: "https://evil.example.com" });
    appMessage({ type: "teach-site", requestId: "r2", url: "https://phys.example.edu" }, { source: null });
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "teach-site" }));
    appMessage({ type: "teach-site", requestId: "r3", url: "https://phys.example.edu" });
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: "teach-site", requestId: "r3", url: "https://phys.example.edu" });
    appMessage({ type: "check-submissions", requestId: "r4", skip: ["owl", 5], taughtSites: [{ id: "phys" }] });
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: "check-submissions", skip: ["owl"], sites: [{ id: "phys" }] });
  });

  it("says hello with its version when the app asks, so the app can tell when it's out of date", async () => {
    const posted = vi.spyOn(window, "postMessage");
    // @ts-expect-error The extension is plain JavaScript with no type declarations.
    await import("./content.js");
    appMessage({ type: "ping" });
    await vi.waitFor(() => expect(posted).toHaveBeenCalledWith(expect.objectContaining({ source: "coursework-extension", type: "ready", version: "1.8.0" }), window.location.origin));
  });

  it("tells the app when a website has been taught, with the request it belongs to", async () => {
    const posted = vi.spyOn(window, "postMessage");
    // @ts-expect-error The extension is plain JavaScript with no type declarations.
    await import("./content.js");
    await chrome.storage.local.set({ taughtSite: { requestId: "r1", cancelled: false, recipe: { item: "li" }, items: [], at: 1 } });
    expect(posted).toHaveBeenCalledWith({ source: "coursework-extension", type: "site-taught", requestId: "r1", cancelled: false, recipe: { item: "li" }, items: [] }, window.location.origin);
  });
});
