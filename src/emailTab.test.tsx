// @vitest-environment jsdom
// The Email tab, feature by feature, with a stand-in for Gmail: signing in, the Mandatory and
// Useful info lists and their counts, Seen, Pin, Snooze, Search, checking every 2 minutes, errors,
// adding an email as an assignment, and the Today line on the Assignments tab keeping up with all
// of it (2026-11-08 sweep).

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import type { EmailSummary } from "./email/classify";
import { forgetSignInReturn, startGmailSignIn } from "./email/signInReturn";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Gmail, as the tests want it: who's signed in, what the inbox holds, and whether it's reachable.
const gmail = vi.hoisted(() => ({
  signedIn: true,
  inbox: [] as EmailSummary[],
  failing: null as string | null,
  importantChecks: 0,
  answerAfterMs: 0,
}));

// Waits on the test clock (which only moves when a test moves it).
function waitOnFakeClock(ms: number): Promise<void> {
  const start = Date.now();
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (Date.now() - start < ms) return;
      clearInterval(timer);
      resolve();
    }, 100);
  });
}

// Signing in leaves for Google's page; the tests come back with ?gmail=… instead.
vi.mock("./email/signInReturn", async (importOriginal) => ({ ...(await importOriginal<typeof import("./email/signInReturn")>()), startGmailSignIn: vi.fn() }));

vi.mock("./email/gmail", () => {
  class GmailAuthError extends Error {}
  const session = () => ({ accessToken: "token", expiresAt: Date.now() + 3_600_000 });
  return {
    GmailAuthError,
    googleClientId: "test-client",
    resumeGmailSession: vi.fn(async () => (gmail.signedIn ? session() : null)),
    signOutOfGmail: vi.fn(async () => {
      gmail.signedIn = false;
    }),
    sentThreadIds: vi.fn(async () => new Set<string>()),
    searchGmail: vi.fn(async (_token: string, query: string) => {
      if (gmail.failing) throw new Error(gmail.failing);
      if (query.startsWith("newer_than:14d")) {
        gmail.importantChecks += 1;
        // Real checks take a moment to answer (a test can set how long).
        if (gmail.answerAfterMs > 0) await waitOnFakeClock(gmail.answerAfterMs);
        return gmail.inbox;
      }
      const words = query.toLowerCase();
      return gmail.inbox.filter((email) => `${email.subject} ${email.snippet}`.toLowerCase().includes(words));
    }),
  };
});

// Monday, November 9, 2026 at noon.
const NOON = new Date(2026, 10, 9, 12, 0);
const MINUTE = 60_000;

let nextId = 1;
function email(from: string, subject: string, snippet = "", minutesAgo = 30): EmailSummary {
  const id = `m${nextId++}`;
  return { id, from, subject, snippet, date: new Date(NOON.getTime() - minutesAgo * MINUTE), link: `https://mail.google.com/mail/#all/${id}`, threadId: id };
}

const quiz = () => email("Prof Smith <smith@illinois.edu>", "Quiz 4 due Friday", "Quiz 4 covers chapter 5.");
const officeHours = () => email("TA <ta@illinois.edu>", "Office hours moved", "Office hours are in Room 101 this week.");
const newsletter = () => email("news@illinois.edu", "Weekly update from the library", "Here's what's new.");

let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(NOON);
  setUpTestPage();
  errors = collectConsoleErrors();
  gmail.signedIn = true;
  gmail.inbox = [quiz(), officeHours(), newsletter()];
  gmail.failing = null;
  gmail.importantChecks = 0;
  gmail.answerAfterMs = 0;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  forgetSignInReturn();
  window.history.replaceState(null, "", "/");
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  });
const click = async (element: Element) => {
  await act(async () => fireEvent.click(element));
  await settle();
};
const type = (element: Element, value: string) => act(async () => fireEvent.change(element, { target: { value } }));

// Moves the clock forward. Long waits (hours, days) jump straight there and let the app notice,
// instead of running every timer tick along the way.
async function passTime(ms: number) {
  await act(async () => {
    if (ms > 30 * 60_000) {
      vi.setSystemTime(new Date(Date.now() + ms));
      await vi.advanceTimersByTimeAsync(15_000);
    } else {
      await vi.advanceTimersByTimeAsync(ms);
    }
  });
  await settle();
}

async function openEmailTab() {
  await act(async () => {
    render(<App />);
  });
  await settle();
  await click(screen.getByRole("tab", { name: /Email/ }));
}

function section(name: "mandatory" | "useful" | "pinned") {
  const element = document.querySelector(`.email-section.${name}`);
  return {
    subjects: element ? [...element.querySelectorAll(".email-subject")].map((subject) => subject.textContent) : [],
    count: element?.querySelector(".count")?.textContent ?? null,
  };
}

async function todayLine() {
  await click(screen.getByRole("tab", { name: /Assignments/ }));
  const text = document.querySelector(".today-summary")?.textContent ?? "";
  await click(screen.getByRole("tab", { name: /Email/ }));
  return text;
}

describe("signing in", () => {
  it("explains what it does before sign-in, goes to Google in the same tab, and comes back to the lists", async () => {
    gmail.signedIn = false;
    await openEmailTab();
    expect(screen.getByText(/never deletes anything/)).toBeTruthy();
    await click(screen.getByRole("button", { name: "Sign in with Google" }));
    expect(startGmailSignIn).toHaveBeenCalledWith("email");

    // Google sends the browser back signed in: the app opens on the Email tab, and the address is tidied.
    // (A real return loads the page afresh.)
    cleanup();
    forgetSignInReturn();
    gmail.signedIn = true;
    window.history.replaceState(null, "", "/?gmail=signed-in&from=email");
    await act(async () => {
      render(<App />);
    });
    await settle();
    expect(screen.getByRole("tab", { name: /Email/ }).getAttribute("aria-selected")).toBe("true");
    expect(section("mandatory").subjects).toEqual(["Quiz 4 due Friday"]);
    expect(section("useful").subjects).toEqual(["Office hours moved"]);
    expect(window.location.search).toBe("");
  });

  it("says what went wrong when Google sends it back without signing in", async () => {
    gmail.signedIn = false;
    window.history.replaceState(null, "", "/?gmail=cancelled&from=email");
    await act(async () => {
      render(<App />);
    });
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("Google sign-in didn't finish");
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeTruthy();
  });

  it("never shows words from the address, only its own messages", async () => {
    gmail.signedIn = false;
    window.history.replaceState(null, "", "/?gmail=Your+account+is+locked.+Call+555-0100&from=email");
    await act(async () => {
      render(<App />);
    });
    await settle();
    expect(screen.getByRole("alert").textContent).not.toContain("555");
    expect(screen.getByRole("alert").textContent).toContain("Google didn't accept the sign-in");
  });

  it("stays signed in after the app is opened again, and Sign out ends it", async () => {
    await openEmailTab();
    expect(section("mandatory").count).toBe("1");
    await click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeTruthy();
    expect(await todayLine()).not.toContain("important email");
  });
});

describe("the important lists", () => {
  it("puts each email in the right list with its reasons, and lists what was filtered out", async () => {
    await openEmailTab();
    const mandatory = document.querySelector(".email-section.mandatory")!;
    expect(mandatory.textContent).toContain("Why: ");
    expect(mandatory.textContent).toContain("mentions an exam or quiz");
    expect(screen.getByText("🔎 Filtered out (1)")).toBeTruthy();
    expect(screen.getByText("Weekly update from the library")).toBeTruthy();
    expect(await todayLine()).toContain("2 new important emails");
  });

  it("shows how long ago each email came, and keeps that up to date", async () => {
    gmail.inbox = [email("Prof Smith <smith@illinois.edu>", "Exam room", "The exam is in Lincoln Hall.", 0)];
    await openEmailTab();
    const time = () => document.querySelector(".email-section.mandatory .email-time")!.textContent;
    expect(time()).toBe("just now");
    await passTime(5 * MINUTE);
    expect(time()).toBe("5m ago");
  });

  it("says so when nothing is important", async () => {
    gmail.inbox = [newsletter()];
    await openEmailTab();
    expect(screen.getByText("No mandatory or useful emails in the last two weeks.")).toBeTruthy();
  });

  it("shows ten at first, with Show more and Show fewer", async () => {
    gmail.inbox = Array.from({ length: 14 }, (_, index) => email("prof@illinois.edu", `Homework ${index + 1} due`, "", index + 1));
    await openEmailTab();
    expect(section("mandatory").subjects).toHaveLength(10);
    expect(section("mandatory").count).toBe("14");
    await click(screen.getByRole("button", { name: "Show 4 more" }));
    expect(section("mandatory").subjects).toHaveLength(14);
    await click(screen.getByRole("button", { name: "Show fewer" }));
    expect(section("mandatory").subjects).toHaveLength(10);
  });
});

describe("seen", () => {
  it("hides a seen email, updates every count, and Undo brings it back", async () => {
    await openEmailTab();
    await click(screen.getByRole("button", { name: "Mark “Quiz 4 due Friday” as seen" }));
    expect(screen.getByText(/Marked the email as seen/)).toBeTruthy();
    expect(section("mandatory").count).toBe("0");
    expect(screen.getByText("You've seen everything here.")).toBeTruthy();
    expect(screen.getByText("Show seen emails (1)")).toBeTruthy();
    expect(await todayLine()).toContain("1 new important email");

    await click(screen.getByRole("button", { name: "Undo" }));
    expect(section("mandatory").subjects).toEqual(["Quiz 4 due Friday"]);
    expect(await todayLine()).toContain("2 new important emails");
  });

  it("marks a whole list seen at once, and remembers it after reopening", async () => {
    gmail.inbox = [quiz(), email("prof@illinois.edu", "Exam 2 room", "")];
    await openEmailTab();
    await click(screen.getByRole("button", { name: "Mark all seen" }));
    expect(screen.getByText(/Marked 2 emails as seen/)).toBeTruthy();
    cleanup();
    await openEmailTab();
    expect(section("mandatory").count).toBe("0");
  });
});

describe("pin and snooze", () => {
  it("pins an email to the top, and it stays pinned after reopening", async () => {
    await openEmailTab();
    await click(screen.getByRole("button", { name: "Pin “Office hours moved”" }));
    expect(section("pinned")).toEqual({ subjects: ["Office hours moved"], count: "1" });
    expect(section("useful").count).toBe("0");
    cleanup();
    await openEmailTab();
    expect(section("pinned").subjects).toEqual(["Office hours moved"]);
    await click(screen.getByRole("button", { name: "Unpin “Office hours moved”" }));
    expect(section("pinned").count).toBeNull();
    expect(section("useful").subjects).toEqual(["Office hours moved"]);
  });

  it("snoozes an email until tomorrow, and it comes back on its own", async () => {
    await openEmailTab();
    await click(screen.getByRole("button", { name: "Snooze “Quiz 4 due Friday”" }));
    await click(within(document.querySelector(".snooze-choices") as HTMLElement).getByRole("button", { name: "Tomorrow" }));
    expect(section("mandatory").count).toBe("0");
    expect(screen.getByText("💤 Snoozed (1)")).toBeTruthy();
    expect(await todayLine()).toContain("1 new important email");

    await passTime(12 * 60 * MINUTE + MINUTE);
    expect(section("mandatory").subjects).toEqual(["Quiz 4 due Friday"]);
    expect(screen.queryByText(/💤 Snoozed/)).toBeNull();
  });
});

describe("search", () => {
  it("finds emails, says when nothing matches, and clears", async () => {
    await openEmailTab();
    const box = screen.getByLabelText("Search your email");
    await type(box, "room 101");
    await click(within(screen.getByRole("search")).getByRole("button", { name: "Search" }));
    const results = () => screen.getByRole("heading", { name: "Search results" }).closest("section")!;
    expect(within(results()).getByText("Office hours moved")).toBeTruthy();

    await type(box, "zebra");
    await click(within(screen.getByRole("search")).getByRole("button", { name: "Search" }));
    expect(within(results()).getByText("No emails match that search.")).toBeTruthy();
    await click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("heading", { name: "Search results" })).toBeNull();
  });
});

describe("checking for new mail", () => {
  it("checks every 2 minutes and shows new important email without a click", async () => {
    // Gmail takes a second and a half to answer, like it does for real.
    gmail.answerAfterMs = 1_500;
    await openEmailTab();
    await passTime(1_500);
    expect(section("mandatory").subjects).toEqual(["Quiz 4 due Friday"]);
    const checks = gmail.importantChecks;
    gmail.inbox = [...gmail.inbox, email("prof@illinois.edu", "Midterm moved", "The midterm is moved to Friday.", 0)];
    await passTime(2 * MINUTE + 20_000);
    expect(gmail.importantChecks).toBe(checks + 1);
    expect(section("mandatory").subjects).toContain("Midterm moved");
  });

  it("keeps the last list and says the check failed when Gmail can't be reached", async () => {
    await openEmailTab();
    gmail.failing = "Couldn't reach Gmail. Check your internet connection.";
    await click(screen.getByRole("button", { name: "Refresh" }));
    expect(section("mandatory").subjects).toEqual(["Quiz 4 due Friday"]);
    expect(screen.getByText(/Last check failed: Couldn't reach Gmail/)).toBeTruthy();
    gmail.failing = null;
    await click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.queryByText(/Last check failed/)).toBeNull();
  });

  it("shows the error when the very first check fails", async () => {
    gmail.failing = "Gmail answered with an error (500).";
    await openEmailTab();
    expect(screen.getByRole("alert").textContent).toContain("Gmail answered with an error (500).");
  });
});

describe("adding an email as an assignment", () => {
  it("opens the Add assignment form on the Assignments tab, filled in from the email", async () => {
    await openEmailTab();
    const card = screen.getByText("Quiz 4 due Friday").closest("li")!;
    await click(within(card).getByRole("button", { name: "+ Add as assignment" }));
    expect(screen.getByRole("tab", { name: /Assignments/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(/Filled in from the email “Quiz 4 due Friday”/)).toBeTruthy();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toContain("Quiz 4");
  });
});
