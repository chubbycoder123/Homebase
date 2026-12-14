// Talking to the cloud reminder worker (see cloud/README.md): saving where it is, sending it the
// reminder list, and asking how it's doing.

import type { SyncPayload, TestRunSummary } from "../../cloud/src/core";
import type { ReminderItem, ReminderSettings } from "./reminders";

export type { SyncPayload, TestRunSummary } from "../../cloud/src/core";

export interface CloudSettings {
  // The worker's address, like https://coursework-reminders.yourname.workers.dev
  url: string;
  // A long random key the worker also has; it proves requests come from this app.
  key: string;
  // True once a Connect worked; while on, the cloud sends phone and email reminders.
  connected: boolean;
}

export const EMPTY_CLOUD: CloudSettings = { url: "", key: "", connected: false };

export interface CloudStatus {
  lastRunAt: number;
  lastSyncAt: number;
  lastError: string;
  // How many Canvas assignments the cloud read on its last run (null: no Canvas link).
  canvasCount?: number | null;
  // The laptop's latest browser test runs (npm run tasks and npm run simulate), for 🩺 Health.
  tests?: { tasks: TestRunSummary | null; simulate: TestRunSummary | null };
  gmailReady: boolean;
  gmailConnected: boolean;
  gmailBroken: boolean;
  log: { at: number; title: string; result: string }[];
}

export function normalizeWorkerUrl(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && !url.search && !url.hash ? url.origin : null;
  } catch {
    return null;
  }
}

// A link code connects another device (like a phone) to the same worker, so the two stay in step:
// the worker's address and the sync key together. It's as private as the sync key.
export function linkCode(cloud: Pick<CloudSettings, "url" | "key">): string {
  return `${cloud.url}#${cloud.key}`;
}

export function parseLinkCode(text: string): Pick<CloudSettings, "url" | "key"> | null {
  const [address, key = "", ...rest] = text.trim().split("#");
  const url = normalizeWorkerUrl(address);
  return url && rest.length === 0 && /^[A-Za-z0-9]{20,200}$/.test(key) ? { url, key } : null;
}

export function newSyncKey(random: () => number = Math.random): string {
  const letters = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const values = typeof crypto !== "undefined" && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(40)) : Uint32Array.from({ length: 40 }, () => Math.floor(random() * 2 ** 32));
  return Array.from(values, (value) => letters[value % letters.length]).join("");
}

export function buildPayload(
  settings: ReminderSettings,
  items: ReminderItem[],
  extras: { feedUrl: string; doneIds: Iterable<string>; snoozes: Record<string, number>; timeZone: string },
  now: Date,
): SyncPayload {
  return {
    version: 1,
    syncedAt: now.getTime(),
    timeZone: extras.timeZone,
    settings: { dayBefore: settings.dayBefore, hourBefore: settings.hourBefore, phone: settings.phone, ntfyTopic: settings.ntfyTopic, email: settings.email, emailAddress: settings.emailAddress },
    feedUrl: extras.feedUrl,
    items: items.map((item) => ({ id: item.id, title: item.title, course: item.course, due: item.due.getTime(), label: item.label, ...(item.url ? { url: item.url } : {}) })),
    doneIds: [...extras.doneIds],
    snoozes: extras.snoozes,
  };
}

// Calls the worker with the sync key; throws an error with a message to show if it fails.
export async function cloudRequest<T>(cloud: Pick<CloudSettings, "url" | "key">, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${cloud.url}${path}`, {
      method: body === undefined && path === "/status" ? "GET" : "POST",
      headers: { Authorization: `Bearer ${cloud.key}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Couldn't reach the worker. Check the address and your internet connection.");
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(data.error ?? `The worker answered with an error (${response.status}).`);
  return data as T;
}

export function sanitizeCloud(raw: unknown): CloudSettings {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<CloudSettings>;
  const url = typeof source.url === "string" ? (normalizeWorkerUrl(source.url) ?? "") : "";
  const key = typeof source.key === "string" && /^[A-Za-z0-9]{24,64}$/.test(source.key) ? source.key : "";
  return { url, key, connected: source.connected === true && url !== "" && key !== "" };
}
