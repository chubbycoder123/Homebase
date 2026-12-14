// @vitest-environment jsdom
// The bar that says to get the Coursework extension or update it (2026-11-13): on a computer in
// Edge or Chrome only, out of date when it's older than extension/manifest.json, and "Not now"
// keeps it away until a newer extension comes out.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "./focus/blocking";
import { compareVersions, EXTENSION_WAIT_MS, forgetExtensionStatus, NEWEST_EXTENSION_VERSION } from "./focus/extensionStatus";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

const LAPTOP_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0";
const PHONE_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";

let errors: ReturnType<typeof collectConsoleErrors>;
let stopExtension: (() => void) | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  setUpTestPage();
  errors = collectConsoleErrors();
  forgetExtensionStatus();
});

afterEach(() => {
  stopExtension?.();
  stopExtension = null;
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

function useBrowser(userAgent: string) {
  vi.stubGlobal("navigator", { ...navigator, userAgent });
}

// An installed extension that answers the app's hello, saying its version (versions before 1.8.0 didn't).
function installExtension(version?: string) {
  const listen = (event: MessageEvent) => {
    if (event.data?.source !== APP_MESSAGE_SOURCE || event.data.type !== "ping") return;
    window.dispatchEvent(new MessageEvent("message", { data: { source: EXTENSION_MESSAGE_SOURCE, type: "ready", version, sites: null, updatedAt: 0 }, origin: window.location.origin, source: window }));
  };
  window.addEventListener("message", listen);
  stopExtension = () => window.removeEventListener("message", listen);
}

async function openApp() {
  await act(async () => {
    render(<App />);
  });
  await act(async () => vi.advanceTimersByTime(EXTENSION_WAIT_MS));
}

const notice = () => screen.queryByRole("status", { name: "Extension" });
const click = (element: Element) => act(async () => fireEvent.click(element));

describe("the extension notice", () => {
  it("tells a new user on a laptop to get the extension, and Not now keeps it away", async () => {
    useBrowser(LAPTOP_EDGE);
    await openApp();
    expect(notice()?.textContent).toContain("Get the Coursework extension");
    await click(screen.getByRole("button", { name: "Setup steps" }));
    expect(notice()?.textContent).toContain("Load unpacked");
    await click(screen.getByRole("button", { name: "Not now" }));
    expect(notice()).toBeNull();

    cleanup();
    forgetExtensionStatus();
    await openApp();
    expect(notice()).toBeNull();
  });

  it("says an older extension is out of date, with how to update it, here and on the Focus tab", async () => {
    useBrowser(LAPTOP_EDGE);
    installExtension();
    await openApp();
    expect(notice()?.textContent).toContain(`Your extension is out of date (1.7.0 → ${NEWEST_EXTENSION_VERSION})`);
    await click(screen.getByRole("button", { name: "Setup steps" }));
    expect(notice()?.textContent).toContain("Reload (↻) on Coursework Focus Blocker");
    await click(screen.getByRole("tab", { name: /Focus/ }));
    expect(document.querySelector(".extension-status")?.textContent).toBe(`⚠ Extension out of date (1.7.0 → ${NEWEST_EXTENSION_VERSION})`);
  });

  it("says nothing once the newest extension is installed", async () => {
    useBrowser(LAPTOP_EDGE);
    installExtension(NEWEST_EXTENSION_VERSION);
    await openApp();
    expect(notice()).toBeNull();
    await click(screen.getByRole("tab", { name: /Focus/ }));
    expect(document.querySelector(".extension-status")?.textContent).toBe("✓ Extension connected");
  });

  it("says nothing on a phone, where extensions don't run", async () => {
    useBrowser(PHONE_CHROME);
    await openApp();
    expect(notice()).toBeNull();
  });

  it("comes back after Not now when a newer extension comes out", async () => {
    useBrowser(LAPTOP_EDGE);
    localStorage.setItem("extensionNoticeDismissed", "missing:1.7.0");
    await openApp();
    expect(notice()?.textContent).toContain("Get the Coursework extension");
  });
});

describe("comparing versions", () => {
  it("compares each part as a number", () => {
    expect(compareVersions("1.7.0", "1.8.0")).toBeLessThan(0);
    expect(compareVersions("1.10.0", "1.9.2")).toBeGreaterThan(0);
    expect(compareVersions("1.8", "1.8.0")).toBe(0);
  });
});
