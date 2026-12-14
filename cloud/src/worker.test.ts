import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncPayload } from "./core";
import { SyncStore } from "./dataStore";
import { fakeStorage } from "./fakeStorage";
import type { Env } from "./worker";
import { handleRequest, runReminders } from "./worker";

// A stand-in for Cloudflare's key-value storage.
function fakeKv() {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string, type?: "json") {
      const value = store.get(key) ?? null;
      return value !== null && type === "json" ? JSON.parse(value) : value;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
    async list({ prefix }: { prefix: string }) {
      return { keys: [...store.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

const KEY = "k".repeat(32);
const ORIGIN = "http://localhost:5173";
const FEED = "https://canvas.illinois.edu/feeds/calendars/user_abc123.ics";
const NOW = new Date("2026-10-23T17:00:00Z"); // Friday, noon in Chicago

// One Canvas assignment due Friday (date only → 11:59 PM Chicago) and one checked off.
const ICS = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "UID:event-assignment-1",
  "DTSTART;VALUE=DATE:20261023",
  "SUMMARY:HW 12 [math_231_120268_260836]",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:event-assignment-2",
  "DTSTART;VALUE=DATE:20261023",
  "SUMMARY:Already done [math_231_120268_260836]",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

function payload(overrides: Partial<SyncPayload> = {}): SyncPayload {
  return {
    version: 1,
    syncedAt: NOW.getTime(),
    timeZone: "America/Chicago",
    settings: { dayBefore: true, hourBefore: true, phone: true, ntfyTopic: "coursework-abcdefghijk23456", email: true, emailAddress: "ryan@illinois.edu" },
    feedUrl: FEED,
    items: [{ id: "manual:owl", title: "OWL 6", course: "CHEM 202", due: Date.parse("2026-10-23T17:30:00Z"), label: "Assignment" }],
    doneIds: ["event-assignment-2"],
    snoozes: {},
    ...overrides,
  };
}

let kv: ReturnType<typeof fakeKv>;
let env: Env;
let emailed: string[];
let canvasStatus: number;
// Gmail's answer to sending, for tests where sending fails.
let gmailSendStatus: number;

beforeEach(() => {
  kv = fakeKv();
  const store = new SyncStore({ storage: fakeStorage() });
  const syncData = { idFromName: () => "owner", get: () => ({ fetch: (url: string, init: RequestInit) => store.fetch(new Request(url, init)) }) };
  env = { REMINDERS: kv as unknown as KVNamespace, SYNC_DATA: syncData as unknown as DurableObjectNamespace, SYNC_KEY: KEY, ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "client-id", GOOGLE_CLIENT_SECRET: "client-secret" };
  emailed = [];
  canvasStatus = 200;
  gmailSendStatus = 200;
  void kv.put("google", JSON.stringify({ refreshToken: "refresh-1", connectedAt: 1 }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === FEED) return new Response(ICS, { status: canvasStatus });
      if (url === "https://ntfy.sh/") throw new Error("The worker shouldn't use ntfy");
      if (url === "https://gmail.googleapis.com/gmail/v1/users/me/messages/send") {
        if (gmailSendStatus !== 200) return new Response("busy", { status: gmailSendStatus });
        // Decode the email the worker built, to check its subject and text.
        const raw = (JSON.parse(String(init?.body)) as { raw: string }).raw.replace(/-/g, "+").replace(/_/g, "/");
        emailed.push(Buffer.from(raw, "base64").toString("utf8"));
        return Response.json({ id: "m1" });
      }
      if (url === "https://oauth2.googleapis.com/token") return Response.json({ refresh_token: "refresh-1", access_token: "access-1" });
      throw new Error(`Unexpected fetch ${url}`);
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

const request = (path: string, init: RequestInit & { key?: string } = {}) =>
  new Request(`https://coursework-reminders.example.workers.dev${path}`, {
    ...init,
    headers: { Origin: ORIGIN, ...(init.key !== undefined ? { Authorization: `Bearer ${init.key}` } : {}), ...(init.body ? { "Content-Type": "application/json" } : {}) },
  });

describe("scheduled reminders", () => {
  it("sends each due reminder once, in the user's timezone, skipping checked-off work", async () => {
    await kv.put("payload", JSON.stringify(payload()));
    await runReminders(env, NOW);
    // OWL is due within the hour; HW 12 is due tonight at 11:59 PM (within a day); "Already done" is checked off.
    expect(emailed).toHaveLength(2);
    expect(emailed.some((mail) => mail.includes("To: ryan@illinois.edu"))).toBe(true);
    const hw = emailed.find((mail) => mail.includes("HW 12"))!;
    expect(hw).toContain("11:59 PM");
    expect(emailed.join("\n")).not.toContain("Already done");
    await runReminders(env, new Date(NOW.getTime() + 5 * 60_000));
    expect(emailed).toHaveLength(2);
  });

  // Found by an independent review (2026-11-11): a reminder was marked sent before sending, so one
  // that failed was never tried again, and the Cloud line in Health stayed green.
  it("tries a failed reminder email again on the next run, and shows the failure until one gets through", async () => {
    gmailSendStatus = 503;
    await kv.put("payload", JSON.stringify(payload()));
    await runReminders(env, NOW);
    expect(emailed).toEqual([]);
    expect(JSON.parse(kv.store.get("status")!).lastError).toMatch(/Couldn't send 2 reminder emails/);

    gmailSendStatus = 200;
    await runReminders(env, new Date(NOW.getTime() + 5 * 60_000));
    expect(emailed).toHaveLength(2);
    expect(JSON.parse(kv.store.get("status")!).lastError).toBe("");
    await runReminders(env, new Date(NOW.getTime() + 10 * 60_000));
    expect(emailed).toHaveLength(2);
  });

  it("gives up on a reminder email after 3 failed tries", async () => {
    gmailSendStatus = 503;
    await kv.put("payload", JSON.stringify(payload()));
    for (let run = 0; run < 4; run++) await runReminders(env, new Date(NOW.getTime() + run * 5 * 60_000));
    gmailSendStatus = 200;
    await runReminders(env, new Date(NOW.getTime() + 20 * 60_000));
    expect(emailed).toEqual([]);
  });

  it("still sends synced reminders when Canvas can't be reached, and notes the problem", async () => {
    canvasStatus = 503;
    await kv.put("payload", JSON.stringify(payload()));
    await runReminders(env, NOW);
    expect(emailed).toHaveLength(1);
    expect(emailed[0]).toContain("OWL 6");
    expect(JSON.parse(kv.store.get("status")!).lastError).toContain("503");
  });

  it("records its check even when email reminders are off, so it doesn't look stopped", async () => {
    await kv.put("payload", JSON.stringify(payload({ settings: { ...payload().settings, email: false } })));
    await runReminders(env, NOW);
    expect(emailed).toEqual([]);
    expect(JSON.parse(kv.store.get("status")!).lastRunAt).toBe(NOW.getTime());
  });

  it("records how many Canvas assignments it read, right away when that changes, so the app can show it ran", async () => {
    await kv.put("payload", JSON.stringify(payload({ settings: { ...payload().settings, email: false } })));
    await runReminders(env, NOW);
    const first = JSON.parse(kv.store.get("status")!);
    expect(first.canvasCount).toBeGreaterThan(0);
    // Canvas failing five minutes later is written at once, with no count.
    canvasStatus = 503;
    await runReminders(env, new Date(NOW.getTime() + 5 * 60_000));
    const second = JSON.parse(kv.store.get("status")!);
    expect(second.canvasCount).toBeNull();
    expect(second.lastRunAt).toBe(NOW.getTime() + 5 * 60_000);
    // The app reads it through /status.
    const answer = await (await handleRequest(request("/status", { key: KEY }), env)).json();
    expect(answer).toMatchObject({ canvasCount: null, lastError: expect.stringContaining("503") });
  });

  it("does nothing until the app has synced", async () => {
    await runReminders(env, NOW);
    expect(emailed).toEqual([]);
  });

  it("never uses ntfy, which Cloudflare's servers can't reach", async () => {
    await kv.put("payload", JSON.stringify(payload()));
    await runReminders(env, NOW);
    expect(vi.mocked(fetch).mock.calls.some(([url]) => url === "https://ntfy.sh/")).toBe(false);
  });

  it("explains why email was skipped when Gmail isn't connected to the cloud", async () => {
    kv.store.delete("google");
    await kv.put("payload", JSON.stringify(payload()));
    await runReminders(env, NOW);
    expect(JSON.parse(kv.store.get("status")!).log[0].result).toContain("Gmail isn't connected");
  });
});

describe("requests from the app", () => {
  it("keeps the shared copy of saved data, only for the app", async () => {
    const push = (key: string) => request("/data/push", { method: "POST", key, body: JSON.stringify({ baseVersion: 0, entries: { theme: { value: "{}", at: 1 } } }) });
    expect((await handleRequest(push("wrong"), env)).status).toBe(401);
    expect(await (await handleRequest(push(KEY), env)).json()).toEqual({ ok: true, version: 1 });
    const pulled = await handleRequest(request("/data/pull", { method: "POST", key: KEY, body: JSON.stringify({ since: 0 }) }), env);
    expect(await pulled.json()).toEqual({ ok: true, version: 1, entries: { theme: { value: "{}", at: 1 } } });
    expect(pulled.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    // Checking for changes doesn't spend KV writes.
    expect(kv.store.has("origin")).toBe(false);
  });

  it("keeps the laptop's latest browser test results for Health, only with the sync key", async () => {
    const run = { kind: "simulate", finishedAt: 5, passed: 2, failed: 0, total: 2, failures: [], warnings: ["x".repeat(1000)], details: ["phone: 150 actions"] };
    const send = (key: string, body: unknown) => request("/test-results", { method: "POST", key, body: JSON.stringify(body) });
    expect((await handleRequest(send("wrong", run), env)).status).toBe(401);
    expect((await handleRequest(send(KEY, { kind: "hack", passed: 1 }), env)).status).toBe(400);
    expect((await handleRequest(send(KEY, run), env)).status).toBe(200);
    const status = (await (await handleRequest(request("/status", { key: KEY }), env)).json()) as { tests: { tasks: unknown; simulate: { details: string[]; warnings: string[] } } };
    expect(status.tests.tasks).toBeNull();
    expect(status.tests.simulate.details).toEqual(["phone: 150 actions"]);
    // Long lines are cut, so a run can't fill the cloud's storage.
    expect(status.tests.simulate.warnings[0]).toHaveLength(300);
  });

  it("keeps each device's Health log for npm run health, cleaned, and only with the sync key", async () => {
    const report = (deviceId: string, message: string) => ({ deviceId, device: "laptop · installed app · example.workers.dev", log: [{ at: 1, since: 1, count: 1, source: "canvas", level: "error", message }] });
    const send = (key: string, body: unknown) => request("/health-log", { method: "POST", key, body: JSON.stringify(body) });
    expect((await handleRequest(send("wrong", report("aaaaaaaaaaaa", "x")), env)).status).toBe(401);
    expect((await handleRequest(send(KEY, { deviceId: "../status", device: "x", log: [] }), env)).status).toBe(400);
    expect((await handleRequest(send(KEY, report("aaaaaaaaaaaa", "Couldn't load " + FEED)), env)).status).toBe(200);
    expect((await handleRequest(send(KEY, report("bbbbbbbbbbbb", "Phone problem")), env)).status).toBe(200);
    expect((await handleRequest(request("/health-log", { key: "wrong" }), env)).status).toBe(401);
    const answer = (await (await handleRequest(request("/health-log", { key: KEY }), env)).json()) as { devices: { deviceId: string; log: { message: string }[] }[] };
    expect(answer.devices.map((device) => device.deviceId).sort()).toEqual(["aaaaaaaaaaaa", "bbbbbbbbbbbb"]);
    const laptop = answer.devices.find((device) => device.deviceId === "aaaaaaaaaaaa")!;
    // The private Canvas link never reaches the cloud's copy.
    expect(laptop.log[0].message).toBe("Couldn't load [link]");
  });

  it("refuses requests without the right sync key", async () => {
    expect((await handleRequest(request("/status"), env)).status).toBe(401);
    expect((await handleRequest(request("/status", { key: "wrong" }), env)).status).toBe(401);
    expect((await handleRequest(request("/status", { key: KEY }), env)).status).toBe(200);
  });

  it("saves a sync and rejects anything that isn't one", async () => {
    expect((await handleRequest(request("/sync", { method: "POST", key: KEY, body: JSON.stringify({ hello: 1 }) }), env)).status).toBe(400);
    const ok = await handleRequest(request("/sync", { method: "POST", key: KEY, body: JSON.stringify(payload()) }), env);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(JSON.parse(kv.store.get("payload")!).items[0].id).toBe("manual:owl");
  });

  it("only lets the app's own address call it from a browser", async () => {
    const other = new Request("https://coursework-reminders.example.workers.dev/status", { headers: { Origin: "https://evil.example", Authorization: `Bearer ${KEY}` } });
    expect((await handleRequest(other, env)).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("sends a test reminder", async () => {
    await kv.put("payload", JSON.stringify(payload()));
    const response = await handleRequest(request("/test", { method: "POST", key: KEY }), env);
    expect(((await response.json()) as { result: string }).result).toBe("Cloud sent to email");
    expect(emailed[0]).toContain("cloud reminder emails reach you");
  });
});

describe("connecting Gmail", () => {
  it("sends you to Google and saves the permission when you come back", async () => {
    const start = (await (await handleRequest(request("/google/start", { method: "POST", key: KEY }), env)).json()) as { url: string };
    const google = new URL(start.url);
    expect(google.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/gmail.send");
    expect(google.searchParams.get("redirect_uri")).toBe("https://coursework-reminders.example.workers.dev/google/callback");
    const state = google.searchParams.get("state")!;
    const back = await handleRequest(request(`/google/callback?state=${state}&code=abc`), env);
    expect(await back.text()).toContain("Gmail is connected");
    expect(JSON.parse(kv.store.get("google")!).refreshToken).toBe("refresh-1");
    // The same link can't be used twice.
    expect(await (await handleRequest(request(`/google/callback?state=${state}&code=abc`), env)).text()).toContain("expired");
  });
});
