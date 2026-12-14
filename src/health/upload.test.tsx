// @vitest-environment jsdom
// Sending this device's 🩺 Health log to the cloud, so `npm run health` can read it (2026-11-12):
// only with the cloud connected and never as a guest, not more than every 15 minutes, and soon after
// Health is opened.

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CloudSettings } from "../reminders/cloud";
import { clearHealthLog, recordHealth } from "./store";
import { deviceLabel, sendHealthLogSoon, UPLOAD_EVERY_MS, uploadDelay, useHealthUpload } from "./upload";

const CLOUD: CloudSettings = { url: "https://coursework-reminders.example.workers.dev", key: "k".repeat(32), connected: true };
let sent: { device: string; deviceId: string; log: { message: string }[] }[];

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (url === `${CLOUD.url}/health-log`) sent.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    }),
  );
  clearHealthLog();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

describe("which device it came from", () => {
  it("tells a phone from the laptop, and the installed app from a browser tab", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 7) Mobile", false, "example.workers.dev")).toBe("phone · browser tab · example.workers.dev");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140", true, "localhost:5173")).toBe("laptop · installed app · localhost:5173");
  });
});

describe("sending the log", () => {
  it("sends a few seconds after the app opens, then waits 15 minutes before sending a change", async () => {
    recordHealth("canvas", "error", "Couldn't load Canvas: https://canvas.illinois.edu/feeds/calendars/user_abc.ics was not found");
    renderHook(() => useHealthUpload(CLOUD));
    await wait(5000);
    expect(sent).toHaveLength(1);
    expect(sent[0].deviceId).toMatch(/^[a-z0-9]{12}$/);
    // The private link was already taken out when it was logged.
    expect(sent[0].log[0].message).toBe("Couldn't load Canvas: [link] was not found");

    await act(async () => recordHealth("email", "ok", "Checked email"));
    await wait(UPLOAD_EVERY_MS - 10_000);
    expect(sent).toHaveLength(1);
    await wait(10_000);
    expect(sent).toHaveLength(2);
    expect(sent[1].log.map((event) => event.message)).toEqual(["Checked email", "Couldn't load Canvas: [link] was not found"]);
    // Keeps the same name for this device.
    expect(sent[1].deviceId).toBe(sent[0].deviceId);
  });

  it("sends within half a minute when 🩺 Health is opened, and not at all when nothing changed", async () => {
    renderHook(() => useHealthUpload(CLOUD));
    await act(async () => recordHealth("sync", "ok", "Synced"));
    await wait(5000);
    expect(sent).toHaveLength(1);
    await act(async () => recordHealth("sync", "error", "Couldn't sync: offline"));
    await act(async () => sendHealthLogSoon());
    await wait(30_000);
    expect(sent).toHaveLength(2);
    await act(async () => sendHealthLogSoon());
    await wait(UPLOAD_EVERY_MS);
    expect(sent).toHaveLength(2);
  });

  it("never sends without the cloud connected, or for a guest", async () => {
    recordHealth("app", "error", "Something");
    const { unmount } = renderHook(() => useHealthUpload({ ...CLOUD, connected: false }));
    await wait(UPLOAD_EVERY_MS);
    unmount();
    localStorage.setItem("guestMode", "on");
    renderHook(() => useHealthUpload(CLOUD));
    await wait(UPLOAD_EVERY_MS);
    expect(sent).toEqual([]);
  });

  it("waits at least a few seconds, and until 15 minutes after the last send", () => {
    expect(uploadDelay(0, 1_000_000, UPLOAD_EVERY_MS)).toBe(5000);
    expect(uploadDelay(1_000_000, 1_060_000, UPLOAD_EVERY_MS)).toBe(UPLOAD_EVERY_MS - 60_000);
  });
});
