// @vitest-environment jsdom
// The extension picking up a newer version from its own folder (selfUpdate.js): only when the
// folder's manifest.json is newer than the one running, so a downloaded copy never reloads itself.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import { isNewer, reloadAppTabs, updateIfNewer } from "./selfUpdate.js";

let onDisk: unknown;
const chrome = {
  runtime: { getManifest: () => ({ version: "1.8.0" }), getURL: (path: string) => `chrome-extension://abc/${path}`, reload: vi.fn() },
  tabs: { query: vi.fn(async () => [{ id: 7 }, { id: 9 }]), reload: vi.fn(async () => {}) },
};

beforeEach(() => {
  vi.stubGlobal("chrome", chrome);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (onDisk instanceof Error) throw onDisk;
      return Response.json({ version: onDisk });
    }),
  );
  chrome.runtime.reload.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

describe("updating from the extension's folder", () => {
  it("reloads when the folder has a newer version", async () => {
    onDisk = "1.9.0";
    expect(await updateIfNewer()).toBe(true);
    expect(chrome.runtime.reload).toHaveBeenCalledOnce();
  });

  it("does nothing when the folder has the same version, so a downloaded copy never reloads over and over", async () => {
    for (const version of ["1.8.0", "1.7.0", 5, undefined]) {
      onDisk = version;
      expect(await updateIfNewer()).toBe(false);
    }
    onDisk = new Error("offline");
    expect(await updateIfNewer()).toBe(false);
    expect(chrome.runtime.reload).not.toHaveBeenCalled();
  });

  it("reloads the open Homebase tabs afterwards, so they reconnect", async () => {
    await reloadAppTabs();
    expect(chrome.tabs.query).toHaveBeenCalledWith({ url: expect.arrayContaining(["https://coursework-dashboard.coursework.workers.dev/*"]) });
    expect(chrome.tabs.reload.mock.calls.map(([id]) => id)).toEqual([7, 9]);
  });

  it("compares versions part by part", () => {
    expect(isNewer("1.10.0", "1.9.2")).toBe(true);
    expect(isNewer("1.8", "1.8.0")).toBe(false);
    expect(isNewer("1.7.9", "1.8.0")).toBe(false);
  });
});
