// The cloud reminder worker. The app syncs its reminder list here; every 5 minutes the worker reads
// the Canvas feed too and emails the reminders that are due (Gmail), so they reach the phone's mail
// app even when the dashboard is closed. It doesn't use ntfy: ntfy.sh turns away Cloudflare's
// servers (429 / 522), so phone notifications stay with the app while it's open.

import { toAssignments } from "../../src/assignments";
import { parseIcs } from "../../src/ics";
import type { Notice } from "../../src/reminders/channels";
import type { DueReminder, ReminderItem } from "../../src/reminders/reminders";
import { dueReminders, reminderMessage, reminderTitle } from "../../src/reminders/reminders";
import type { SyncPayload, TestRunSummary } from "./core";
import { canvasReminderItems, mergeItems, parseHealthReport, parsePayload, parseTestSummary, pruneSent, sameKey } from "./core";
import type { GoogleConfig } from "./google";
import { consentUrl, exchangeCode, GmailDisconnectedError, sendGmail } from "./google";

export { SyncStore } from "./dataStore";

// A whole push of every saved piece at its largest, with room to spare.
const MAX_DATA_REQUEST_LENGTH = 20_000_000;
const HEALTH_PREFIX = "health:";
const HEALTH_KEEP_SECONDS = 30 * 24 * 60 * 60;

export interface Env {
  REMINDERS: KVNamespace;
  // The shared copy of the app's saved data (dataStore.ts).
  SYNC_DATA: DurableObjectNamespace;
  // Shared with the app; every request from the app must carry it.
  SYNC_KEY: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  // Web pages allowed to call the worker, comma-separated (the app's address).
  ALLOWED_ORIGINS: string;
}

interface GoogleState {
  refreshToken: string;
  connectedAt: number;
  // Set when Google stops accepting the permission; the phone is told once.
  brokenAt?: number;
}

interface Status {
  lastRunAt: number;
  lastSyncAt: number;
  lastError: string;
  // How many assignments the Canvas feed had on the last run (null: no link, or Canvas failed),
  // so the app can warn if it suddenly drops to 0.
  canvasCount?: number | null;
  log: { at: number; title: string; result: string }[];
}

const EMPTY_STATUS: Status = { lastRunAt: 0, lastSyncAt: 0, lastError: "", canvasCount: null, log: [] };
// KV allows about 1,000 writes a day on the free plan, so a quiet run only records itself this often.
const STATUS_WRITE_EVERY_MS = 30 * 60 * 1000;

async function readJson<T>(env: Env, key: string, fallback: T): Promise<T> {
  try {
    return ((await env.REMINDERS.get(key, "json")) as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function googleConfig(env: Env, origin: string): GoogleConfig | null {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, redirectUri: `${origin}/google/callback` };
}

// Where Google sends you back; the scheduled run has no request, so the worker remembers its own address.
async function workerOrigin(env: Env, request?: Request): Promise<string> {
  if (request) {
    const origin = new URL(request.url).origin;
    if ((await env.REMINDERS.get("origin")) !== origin) await env.REMINDERS.put("origin", origin);
    return origin;
  }
  return (await env.REMINDERS.get("origin")) ?? "";
}

// Emails one notice if email reminders are on; returns what happened, for the log, and why the
// email failed if it did (null when it went out or wasn't meant to).
async function deliver(env: Env, payload: SyncPayload, notice: Notice, origin: string): Promise<{ result: string; emailFailed: string | null }> {
  const results: string[] = [];
  let emailFailed: string | null = null;
  const { settings } = payload;
  if (settings.email) {
    const google = await readJson<GoogleState | null>(env, "google", null);
    const config = googleConfig(env, origin);
    if (!google || !config) {
      results.push("email skipped: Gmail isn't connected to the cloud yet");
    } else if (google.brokenAt) {
      results.push("email skipped: connect Gmail to the cloud again");
    } else {
      try {
        await sendGmail(config, google.refreshToken, settings.emailAddress, notice);
        results.push("email");
      } catch (error) {
        // The Reminders panel shows "needs reconnecting" from here on.
        if (error instanceof GmailDisconnectedError) await env.REMINDERS.put("google", JSON.stringify({ ...google, brokenAt: Date.now() }));
        emailFailed = error instanceof Error ? error.message : "unknown error";
        results.push(`email failed: ${emailFailed}`);
      }
    }
  }
  return { result: results.length > 0 ? `Cloud sent to ${results.join(", ")}` : "Email reminders are off, so the cloud has nothing to send", emailFailed };
}

async function canvasItems(payload: SyncPayload): Promise<{ items: ReminderItem[]; count: number | null }> {
  if (!payload.feedUrl) return { items: [], count: null };
  // Canvas turns away requests that don't say what they are.
  const response = await fetch(payload.feedUrl, { headers: { Accept: "text/calendar", "User-Agent": "CourseworkDashboard/1.0 (cloud reminders)" } });
  if (!response.ok) throw new Error(`Canvas answered with an error (${response.status}).`);
  const assignments = toAssignments(parseIcs(await response.text()));
  return { items: canvasReminderItems(assignments, payload.timeZone), count: assignments.length };
}

const MAX_SEND_TRIES = 3;

// The scheduled check: finds reminders that are due and sends each one once.
export async function runReminders(env: Env, now: Date): Promise<void> {
  const payload = await readJson<SyncPayload | null>(env, "payload", null);
  if (!payload) return;
  const status = await readJson<Status>(env, "status", EMPTY_STATUS);
  let error = "";
  let canvas: ReminderItem[] = [];
  let canvasCount: number | null = null;
  try {
    ({ items: canvas, count: canvasCount } = await canvasItems(payload));
  } catch (problem) {
    // Reminders from the last sync still go out if Canvas can't be reached.
    error = problem instanceof Error ? problem.message : "Couldn't read the Canvas feed.";
  }
  const items = mergeItems(payload, canvas, now);
  const sent = pruneSent(await readJson<Record<string, number>>(env, "sent", {}), now);
  // With email off there's nothing to send, but the check is still recorded so the app can show it ran.
  const due: DueReminder[] = payload.settings.email ? dueReminders(items, { ...payload.settings, desktop: false }, new Set(Object.keys(sent)), now) : [];
  if (due.length > 0) {
    // Recorded before sending, so a slow send can't cause a duplicate on the next run.
    for (const reminder of due) sent[reminder.key] = now.getTime();
    await env.REMINDERS.put("sent", JSON.stringify(sent));
    const origin = await workerOrigin(env);
    // A failed email is tried again on the next runs (while it's still due), at most MAX_SEND_TRIES
    // times, and shows on the Cloud line in Health until one gets through (2026-11-11).
    const tries = await readJson<Record<string, number>>(env, "sendTries", {});
    const failures: string[] = [];
    for (const reminder of due) {
      const notice = { title: reminderTitle(reminder, now, payload.timeZone), message: reminderMessage(reminder, now, payload.timeZone), urgent: reminder.timing === "hour", url: reminder.item.url };
      const { result, emailFailed } = await deliver(env, payload, notice, origin);
      status.log = [{ at: now.getTime(), title: notice.title, result }, ...status.log].slice(0, 20);
      if (emailFailed) {
        failures.push(emailFailed);
        tries[reminder.key] = (tries[reminder.key] ?? 0) + 1;
        if (tries[reminder.key] < MAX_SEND_TRIES) delete sent[reminder.key];
      } else {
        delete tries[reminder.key];
      }
    }
    if (failures.length > 0) {
      error = `Couldn't send ${failures.length === 1 ? "a reminder email" : `${failures.length} reminder emails`} (${failures[0]}). ${error}`.trim();
      await env.REMINDERS.put("sent", JSON.stringify(sent));
    }
    // Only reminders still in "sent" can need another try, so the rest are let go.
    for (const key of Object.keys(tries)) if (!(key in sent) && !due.some((reminder) => reminder.key === key)) delete tries[key];
    await env.REMINDERS.put("sendTries", JSON.stringify(tries));
  }
  // A change in how many assignments Canvas has is written right away, so a sudden 0 shows soon.
  const canvasChanged = canvasCount !== (status.canvasCount ?? null);
  if (due.length > 0 || error !== status.lastError || canvasChanged || now.getTime() - status.lastRunAt > STATUS_WRITE_EVERY_MS) {
    await env.REMINDERS.put("status", JSON.stringify({ ...status, lastRunAt: now.getTime(), lastError: error, canvasCount }));
  }
}

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = env.ALLOWED_ORIGINS.split(",").map((value) => value.trim());
  return allowed.includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin" }
    : {};
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

function page(title: string, message: string): Response {
  const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)}</title><body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem"><h1>${escape(title)}</h1><p>${escape(message)}</p></body>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const cors = corsHeaders(env, request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  // Google's page sends you back here after you allow sending email.
  if (url.pathname === "/google/callback" && request.method === "GET") {
    const state = url.searchParams.get("state") ?? "";
    const code = url.searchParams.get("code");
    if (!state || !(await env.REMINDERS.get(`oauth:${state}`))) return page("That link has expired", "Go back to the app and click Connect Gmail to cloud again.");
    await env.REMINDERS.delete(`oauth:${state}`);
    const config = googleConfig(env, await workerOrigin(env, request));
    if (!code || !config) return page("Gmail wasn't connected", url.searchParams.get("error") === "access_denied" ? "You chose not to allow it. Nothing changed." : "Something was missing. Try again from the app.");
    try {
      const refreshToken = await exchangeCode(config, code);
      await env.REMINDERS.put("google", JSON.stringify({ refreshToken, connectedAt: Date.now() } satisfies GoogleState));
      return page("Gmail is connected", "Cloud reminders can now email you. You can close this tab and go back to the app.");
    } catch (error) {
      return page("Gmail wasn't connected", error instanceof Error ? error.message : "Try again from the app.");
    }
  }

  if (url.pathname === "/" && request.method === "GET") return page("Homebase reminders", "This worker sends your Homebase reminders. There's nothing to see here.");

  // Everything else comes from the app and needs the sync key.
  const given = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!sameKey(given, env.SYNC_KEY ?? "")) return json({ ok: false, error: "The sync key doesn't match the one saved in the worker." }, 401, cors);

  // Keeping the laptop and phone in step (dataStore.ts). Devices check often, so this comes before
  // anything that touches KV.
  if ((url.pathname === "/data/pull" || url.pathname === "/data/push") && request.method === "POST") {
    const body = await request.text();
    if (body.length > MAX_DATA_REQUEST_LENGTH) return json({ ok: false, error: "That's too much to save at once." }, 413, cors);
    const store = env.SYNC_DATA.get(env.SYNC_DATA.idFromName("owner"));
    const answer = await store.fetch(`https://sync-data${url.pathname.slice("/data".length)}`, { method: "POST", body });
    return json(await answer.json(), answer.status, cors);
  }

  const origin = await workerOrigin(env, request);

  if (url.pathname === "/sync" && request.method === "POST") {
    const payload = parsePayload(await request.json().catch(() => null));
    if (!payload) return json({ ok: false, error: "That doesn't look like a reminder list from the app." }, 400, cors);
    await env.REMINDERS.put("payload", JSON.stringify(payload));
    const status = await readJson<Status>(env, "status", EMPTY_STATUS);
    await env.REMINDERS.put("status", JSON.stringify({ ...status, lastSyncAt: Date.now() }));
    return json({ ok: true }, 200, cors);
  }

  // The laptop's browser test results (browser-tests/run.ts), for 🩺 Health on every device.
  if (url.pathname === "/test-results" && request.method === "POST") {
    const summary = parseTestSummary(await request.json().catch(() => null));
    if (!summary) return json({ ok: false, error: "That doesn't look like a test run summary." }, 400, cors);
    await env.REMINDERS.put(`tests:${summary.kind}`, JSON.stringify(summary));
    return json({ ok: true }, 200, cors);
  }

  // Each device's 🩺 Health log (src/health/upload.ts), read on the laptop with `npm run health`.
  // Kept 30 days, so a device that stops sending (an old copy of the app) drops off by itself.
  if (url.pathname === "/health-log" && request.method === "POST") {
    const report = parseHealthReport(await request.json().catch(() => null));
    if (!report) return json({ ok: false, error: "That doesn't look like a Health log." }, 400, cors);
    await env.REMINDERS.put(`${HEALTH_PREFIX}${report.deviceId}`, JSON.stringify({ ...report, sentAt: Date.now() }), { expirationTtl: HEALTH_KEEP_SECONDS });
    return json({ ok: true }, 200, cors);
  }

  if (url.pathname === "/health-log" && request.method === "GET") {
    const listed = await env.REMINDERS.list({ prefix: HEALTH_PREFIX, limit: 20 });
    const devices = (await Promise.all(listed.keys.map((key) => readJson<unknown>(env, key.name, null)))).filter(Boolean);
    return json({ ok: true, devices }, 200, cors);
  }

  if (url.pathname === "/status" && request.method === "GET") {
    const status = await readJson<Status>(env, "status", EMPTY_STATUS);
    const google = await readJson<GoogleState | null>(env, "google", null);
    const tests = { tasks: await readJson<TestRunSummary | null>(env, "tests:tasks", null), simulate: await readJson<TestRunSummary | null>(env, "tests:simulate", null) };
    return json({ ok: true, ...status, tests, gmailReady: Boolean(googleConfig(env, origin)), gmailConnected: Boolean(google && !google.brokenAt), gmailBroken: Boolean(google?.brokenAt) }, 200, cors);
  }

  if (url.pathname === "/test" && request.method === "POST") {
    const payload = await readJson<SyncPayload | null>(env, "payload", null);
    if (!payload) return json({ ok: false, error: "Nothing synced yet. Save the cloud settings in the app first." }, 409, cors);
    const { result } = await deliver(env, payload, { title: "Test reminder from the cloud", message: "If you can read this, cloud reminder emails reach you, even when the app is closed.", urgent: false }, origin);
    return json({ ok: true, result }, 200, cors);
  }

  if (url.pathname === "/google/start" && request.method === "POST") {
    const config = googleConfig(env, origin);
    if (!config) return json({ ok: false, error: "The worker doesn't have the Google client ID and secret yet. See the cloud setup steps." }, 409, cors);
    const state = crypto.randomUUID();
    await env.REMINDERS.put(`oauth:${state}`, "1", { expirationTtl: 600 });
    return json({ ok: true, url: consentUrl(config, state) }, 200, cors);
  }

  return json({ ok: false, error: "Not found." }, 404, cors);
}

export default {
  fetch: handleRequest,
  async scheduled(_controller: ScheduledController, env: Env, context: ExecutionContext): Promise<void> {
    context.waitUntil(runReminders(env, new Date()));
  },
} satisfies ExportedHandler<Env>;
