// @vitest-environment jsdom
// Automatic check-off says how many assignments it checked off: one finished homework is one,
// even though OWL and CS 124 homework is both on the list and in the extension's answer (Ryan saw
// "Checked off 2" for one, 2026-11-07).

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { loadDoneIds, saveCs124Homework, saveFeedUrl, saveOwlAssignments } from "./storage";
import { installFakeExtension } from "./testing/fakeExtension";
import type { FakeExtension } from "./testing/fakeExtension";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

const soon = new Date(Date.now() + 2 * 86_400_000);
const soonDay = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
const trees = { id: "fall2026-java-trees", title: "Trees", lessonDay: soonDay, done: false, link: "https://www.cs124.org/lessons" };
const graphs = { id: "fall2026-java-graphs", title: "Graphs", lessonDay: soonDay, done: false, link: "https://www.cs124.org/lessons" };
const owlHomework = { id: "1", course: "chem_202_120268_265938", title: "Due Friday", day: soonDay, time: "21:00", submitted: false, link: "" };

let extension: FakeExtension;

beforeEach(() => {
  setUpTestPage();
  collectConsoleErrors();
  // The check runs after Canvas loads its assignments, so there's a Canvas link with one on it.
  saveFeedUrl("https://canvas.illinois.edu/feeds/calendars/user_abc123.ics");
  const canvasFeed = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:event-assignment-1", `DTSTART;VALUE=DATE:${soonDay.replaceAll("-", "")}`, "SUMMARY:HW 12 [math_231_120268_260836]", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url === "/api/canvas-feed" ? new Response(canvasFeed, { status: 200 }) : Response.json({ error: "Not signed in" }, { status: 401 }))),
  );
});

afterEach(() => {
  extension.uninstall();
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function openAppAfterFinishing(answer: Record<string, unknown>) {
  extension = installFakeExtension({ check: () => answer });
  await act(async () => {
    render(<App />);
  });
}

describe("the automatic check-off message", () => {
  it("names the one CS 124 homework it checked off", async () => {
    saveCs124Homework([trees, graphs]);
    await openAppAfterFinishing({ cs124Homework: [{ ...trees, done: true }, graphs] });
    expect(await screen.findByText(/Checked off “Homework: Trees” because you finished it on cs124\.org/, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByText(/Checked off 2/)).toBeNull();
  });

  it("names the one OWL homework it checked off", async () => {
    saveOwlAssignments([owlHomework]);
    await openAppAfterFinishing({ owlAssignments: [{ ...owlHomework, submitted: true }] });
    expect(await screen.findByText(/Checked off “OWL homework” because you finished it on OWL/, {}, { timeout: 5000 })).toBeTruthy();
  });

  it("counts two when two were finished", async () => {
    saveCs124Homework([trees, graphs]);
    await openAppAfterFinishing({ cs124Homework: [{ ...trees, done: true }, { ...graphs, done: true }] });
    expect(await screen.findByText(/Checked off 2 assignments you finished on cs124\.org/, {}, { timeout: 5000 })).toBeTruthy();
    expect(loadDoneIds().size).toBe(2);
  });
});
