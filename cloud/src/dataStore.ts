// The shared copy of the app's saved data, which keeps the laptop and phone in step (the merging
// happens in the app, src/sync/). It lives in a Durable Object rather than KV: KV can show a
// device a copy up to a minute old and allows about 1,000 saves a day, while a Durable Object is
// always current and answers one request at a time, so two devices saving at once can't
// overwrite each other.

// One saved piece (like "doneAssignmentIds"): its text as the app stores it (null once removed),
// when a device changed it, and the version that change made.
export interface DataEntry {
  value: string | null;
  at: number;
  version: number;
}

export interface PullAnswer {
  ok: true;
  version: number;
  // Only what changed after the version the device already has.
  entries: Record<string, { value: string | null; at: number }>;
}

export type PushAnswer = { ok: true; version: number } | { ok: false; conflict: true; version: number } | { ok: false; error: string };

// The parts of a Durable Object's storage this uses (a Map stands in for it in tests).
export interface DataStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
}

const ENTRY_PREFIX = "entry:";
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
// A Durable Object keeps up to 2 MB per saved value.
export const MAX_VALUE_LENGTH = 1_500_000;
const MAX_ENTRIES = 100;

async function currentVersion(storage: DataStorage): Promise<number> {
  return (await storage.get<number>("version")) ?? 0;
}

export async function pullData(storage: DataStorage, since: unknown): Promise<PullAnswer> {
  const after = typeof since === "number" && Number.isInteger(since) && since >= 0 ? since : 0;
  const entries: PullAnswer["entries"] = {};
  for (const [name, entry] of await storage.list<DataEntry>({ prefix: ENTRY_PREFIX })) {
    if (entry.version > after) entries[name.slice(ENTRY_PREFIX.length)] = { value: entry.value, at: entry.at };
  }
  return { ok: true, version: await currentVersion(storage), entries };
}

function cleanEntries(raw: unknown): Record<string, { value: string | null; at: number }> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const pairs = Object.entries(raw as Record<string, unknown>);
  if (pairs.length === 0 || pairs.length > MAX_ENTRIES) return null;
  const clean: Record<string, { value: string | null; at: number }> = {};
  for (const [key, entry] of pairs) {
    if (!KEY_PATTERN.test(key) || typeof entry !== "object" || entry === null) return null;
    const { value, at } = entry as { value?: unknown; at?: unknown };
    if (!(value === null || (typeof value === "string" && value.length <= MAX_VALUE_LENGTH))) return null;
    if (typeof at !== "number" || !Number.isFinite(at)) return null;
    clean[key] = { value, at };
  }
  return clean;
}

// Saves a device's changes, but only if the device merged them with the newest copy; otherwise it
// is told to pull and merge again.
export async function pushData(storage: DataStorage, baseVersion: unknown, rawEntries: unknown): Promise<PushAnswer> {
  const entries = cleanEntries(rawEntries);
  if (!entries) return { ok: false, error: "That doesn't look like saved data from the app." };
  const version = await currentVersion(storage);
  if (baseVersion !== version) return { ok: false, conflict: true, version };
  const next = version + 1;
  const writes: Record<string, unknown> = { version: next };
  for (const [key, { value, at }] of Object.entries(entries)) {
    writes[`${ENTRY_PREFIX}${key}`] = { value, at, version: next } satisfies DataEntry;
  }
  await storage.put(writes);
  return { ok: true, version: next };
}

// The Durable Object itself: one per worker (the owner's), reached only through the worker, which
// checks the sync key first.
export class SyncStore {
  private readonly storage: DataStorage;

  constructor(state: { storage: DataStorage }) {
    this.storage = state.storage;
  }

  async fetch(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const path = new URL(request.url).pathname;
    if (path === "/pull") return Response.json(await pullData(this.storage, body?.since));
    if (path === "/push") return Response.json(await pushData(this.storage, body?.baseVersion, body?.entries));
    return Response.json({ ok: false, error: "Not found." }, { status: 404 });
  }
}
