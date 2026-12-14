// @vitest-environment jsdom
// The app as the real page opens it (main.tsx), kept in step with Ryan's other device.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pullData, pushData } from "../../cloud/src/dataStore";
import { fakeStorage } from "../../cloud/src/fakeStorage";
import { saveCloud } from "../storage";
import { collectConsoleErrors, setUpTestPage } from "../testing/testPage";
import SyncedApp from "./SyncedApp";

const WORKER = "https://coursework-reminders.example.workers.dev";
const soon = new Date(Date.now() + 3 * 86_400_000);
const soonDay = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
const fromPhone = (title: string) => ({ id: title, title, course: "CHEM 203", day: soonDay, time: "", url: "", repeatUntil: "" });

let cloud: ReturnType<typeof fakeStorage>;
let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  setUpTestPage();
  errors = collectConsoleErrors();
  cloud = fakeStorage();
  // The cloud worker answers the sync; the app's own server answers as if nobody is signed in.
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { since?: number; baseVersion?: number; entries?: unknown };
      if (url === `${WORKER}/data/pull`) return Response.json(await pullData(cloud, body.since));
      if (url === `${WORKER}/data/push`) return Response.json(await pushData(cloud, body.baseVersion, body.entries));
      if (url === `${WORKER}/status`) return Response.json({ ok: true, lastRunAt: 0, lastSyncAt: 0, lastError: "", gmailReady: false, gmailConnected: false, gmailBroken: false, log: [] });
      return Response.json({ error: "Not signed in" }, { status: 401 });
    }),
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function openApp() {
  await act(async () => {
    render(
      <StrictMode>
        <SyncedApp />
      </StrictMode>,
    );
  });
}

// The phone saves an added assignment to the cloud.
async function phoneAdds(titles: string[]) {
  const { version } = await pullData(cloud, 0);
  await pushData(cloud, version, { manualAssignments: { value: JSON.stringify(titles.map(fromPhone)), at: Date.now() } });
}

async function comeBackToTheApp() {
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("the app kept in step with the other device", () => {
  it("opens like the real page, without errors", async () => {
    await openApp();
    expect(screen.getByRole("tab", { name: /Assignments/ })).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });

  it("shows what the phone added, on the same tab, but waits while a panel is open", async () => {
    saveCloud({ url: WORKER, key: "k".repeat(40), connected: true });
    await phoneAdds(["Lab report from the phone"]);
    await openApp();
    expect(await screen.findByText("Lab report from the phone")).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("tab", { name: /Email/ })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /More/ })));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Reminders/ })));
    await phoneAdds(["Lab report from the phone", "Quiz from the phone"]);
    await comeBackToTheApp();
    expect(screen.getByRole("heading", { name: "Reminders" })).toBeTruthy();
    expect(await screen.findByText(/changes from your other device will appear when you're done here/)).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Done" })));
    await comeBackToTheApp();
    await waitFor(() => expect(screen.getByRole("tab", { name: /Email/ }).getAttribute("aria-selected")).toBe("true"));
    await act(async () => fireEvent.click(screen.getByRole("tab", { name: /Assignments/ })));
    expect(await screen.findByText("Quiz from the phone")).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });
});
