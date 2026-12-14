// What the browser tests share: where the app is, the phone and laptop sizes, a made-up Canvas
// feed, and a watch for errors and sideways scrolling.

import type { Page, TestInfo } from "@playwright/test";
import { devices } from "@playwright/test";

export const HOMEBASE_URL = process.env.HOMEBASE_URL ?? "https://coursework-dashboard.coursework.workers.dev";

export function browserProjects() {
  return [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
  ];
}

const pad = (value: number) => String(value).padStart(2, "0");
const icsTime = (date: Date) => `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00Z`;

// A day from today at a time, in the browser's time zone (America/Chicago).
export function dayFromToday(days: number, hour = 23, minute = 0): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute);
}

export function dateInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface FakeAssignment {
  id: number;
  title: string;
  due: Date;
  course?: string;
}

// Answers the app's Canvas request inside the browser with these assignments; the request never
// leaves the browser, so no real Canvas link is needed or used.
export async function serveFakeCanvas(page: Page, assignments: FakeAssignment[]): Promise<void> {
  await page.route("**/api/canvas-feed", (route) => {
    const events = assignments.flatMap((item) => [
      "BEGIN:VEVENT",
      `UID:event-assignment-${item.id}`,
      `DTSTART:${icsTime(item.due)}`,
      `SUMMARY:${item.title} [${item.course ?? "math_231_120268_260836"}]`,
      "END:VEVENT",
    ]);
    return route.fulfill({ status: 200, contentType: "text/calendar", body: ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR"].join("\r\n") });
  });
}

export const FAKE_FEED_LINK = "https://canvas.illinois.edu/feeds/calendars/user_browsertest.ics";

// Collects errors the page reports. "Failed to load resource" is the browser noting an expected
// "not signed in" answer (Gmail), not a problem in the app.
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`Page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(`Console error: ${message.text()}`);
  });
  return errors;
}

// The page scrolling sideways (something wider than the screen). Reported as a warning for now:
// phone-friendly tabs aren't built yet (PLAN.md, Next).
export async function noteSidewaysScroll(page: Page, testInfo: TestInfo, where: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) testInfo.annotations.push({ type: "warning", description: `${where}: the page scrolls sideways by ${overflow}px on ${testInfo.project.name}` });
}

// Opens a ☰ More panel by its name.
export async function openMorePanel(page: Page, name: RegExp): Promise<void> {
  await page.getByRole("button", { name: /More/ }).click();
  await page.getByRole("menuitem", { name }).click();
}

// Switches tabs on any screen size (the tab bar is on the side or the top).
export async function openTab(page: Page, name: RegExp): Promise<void> {
  await page.getByRole("tab", { name }).click();
}

// Opens Homebase and waits for the app itself, not every last image or font.
export async function openHomebase(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Homebase" }).waitFor();
}

// The folded section with this title (it says "Hide <title>" while open).
function foldSection(page: Page, title: string) {
  return page.locator("details.fold", { has: page.locator("summary", { hasText: new RegExp(`^(${title}|Hide ${title.toLowerCase()})`) }) }).first();
}

// Opens or folds a section (like Daily tasks, folded for a new user) by its title.
export async function setFolded(page: Page, title: string, folded: boolean): Promise<void> {
  const section = foldSection(page, title);
  const open = await section.evaluate((element) => (element as HTMLDetailsElement).open);
  if (open === folded) await section.locator("summary").first().click();
}

// The one line a folded section shows.
export function foldLine(page: Page, title: string) {
  return foldSection(page, title).locator(".fold-note");
}

export interface FakeEmail {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  hoursAgo?: number;
}

// Stands in for Gmail inside the browser: the app's "stay signed in" request gets a made-up token,
// and Gmail's list and message requests get these emails. Nothing reaches Google, and no real
// inbox is read. `gmail.fail` makes the next requests fail the way Gmail does: "expired" (401) or
// "down" (500).
export async function serveFakeGmail(page: Page, emails: FakeEmail[]): Promise<{ fail: "expired" | "down" | null; searches: string[] }> {
  const state: { fail: "expired" | "down" | null; searches: string[] } = { fail: null, searches: [] };
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type" };
  await page.route("**/api/google/refresh", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "fake-token", expiresAt: Date.now() + 3_600_000 }) }),
  );
  await page.route("https://gmail.googleapis.com/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (state.fail === "expired") return route.fulfill({ status: 401, headers: cors, body: "" });
    if (state.fail === "down") return route.fulfill({ status: 500, headers: cors, body: "" });
    const url = new URL(request.url());
    const json = (body: unknown) => route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
    const id = url.pathname.match(/\/messages\/([^/]+)$/)?.[1];
    if (id) {
      const email = emails.find((each) => each.id === id);
      if (!email) return route.fulfill({ status: 404, headers: cors, body: "" });
      return json({
        id: email.id,
        threadId: `thread-${email.id}`,
        labelIds: ["INBOX"],
        snippet: email.snippet,
        internalDate: String(Date.now() - (email.hoursAgo ?? 1) * 3_600_000),
        payload: { mimeType: "text/plain", headers: [{ name: "From", value: email.from }, { name: "Subject", value: email.subject }], body: { data: "" } },
      });
    }
    const query = url.searchParams.get("q") ?? "";
    if (query.startsWith("in:sent")) return json({});
    // The app's own two-week query lists everything; anything else is a search by its words.
    const words = query.split(/\s+/).filter((word) => word && !/^-?[a-z_]+:/.test(word));
    if (words.length > 0) state.searches.push(words.join(" "));
    const matches = emails.filter((email) => words.every((word) => `${email.subject} ${email.snippet}`.toLowerCase().includes(word.toLowerCase())));
    return json(matches.length === 0 ? { resultSizeEstimate: 0 } : { messages: matches.map((email) => ({ id: email.id, threadId: `thread-${email.id}` })) });
  });
  return state;
}
