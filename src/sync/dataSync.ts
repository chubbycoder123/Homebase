// Keeping the laptop's and phone's saved data in step through the cloud worker
// (cloud/src/dataStore.ts). One round: pull what the other device changed, merge it with what
// changed here (merge.ts), send the result back, and save the merged copy here. The cloud only
// accepts a result merged with its newest copy, so if the other device saved in between, the round
// starts over.

import { mergeSaved } from "./merge";

// The last copy this device and the cloud agreed on, and when each piece changed here since.
export interface SyncBase {
  version: number;
  values: Record<string, string | null>;
  changedAt: Record<string, number>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizeSyncBase(raw: unknown): SyncBase | null {
  if (!isRecord(raw)) return null;
  const { version, values, changedAt } = raw;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0 || !isRecord(values)) return null;
  return {
    version,
    values: Object.fromEntries(Object.entries(values).filter(([, value]) => value === null || typeof value === "string")) as Record<string, string | null>,
    changedAt: isRecord(changedAt) ? (Object.fromEntries(Object.entries(changedAt).filter(([, at]) => typeof at === "number" && Number.isFinite(at))) as Record<string, number>) : {},
  };
}

interface PullAnswer {
  version: number;
  entries: Record<string, { value: string | null; at: number }>;
}

type PushAnswer = { ok: true; version: number } | { ok: false; conflict?: boolean; error?: string };

export interface SyncDeps {
  keys: readonly string[];
  read: (key: string) => string | null;
  write: (key: string, value: string | null) => void;
  loadBase: () => SyncBase | null;
  saveBase: (base: SyncBase) => void;
  request: <T>(path: "/data/pull" | "/data/push", body: unknown) => Promise<T>;
  // False while applying the other device's changes would lose something (see hold.ts).
  canApply: () => boolean;
  now: () => number;
}

export type SyncResult = { kind: "synced"; incoming: string[]; sent: string[] } | { kind: "waiting" };

const ATTEMPTS = 3;

// Notes when each piece changed here, so a tie with the other device goes to the newer change.
// Returns the keys that changed since the last sync.
export function noteLocalChanges(deps: Pick<SyncDeps, "keys" | "read" | "loadBase" | "saveBase" | "now">): string[] {
  const base = deps.loadBase();
  if (!base) return [];
  const changed = deps.keys.filter((key) => deps.read(key) !== (base.values[key] ?? null));
  const changedAt = Object.fromEntries(changed.map((key) => [key, base.changedAt[key] ?? deps.now()]));
  if (JSON.stringify(changedAt) !== JSON.stringify(base.changedAt)) deps.saveBase({ ...base, changedAt });
  return changed;
}

export async function syncOnce(deps: SyncDeps): Promise<SyncResult> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    noteLocalChanges(deps);
    const base = deps.loadBase();
    const local = Object.fromEntries(deps.keys.map((key) => [key, deps.read(key)]));
    const pulled = await deps.request<PullAnswer>("/data/pull", { since: base?.version ?? 0 });

    const merged: Record<string, string | null> = {};
    // What the cloud holds now, where it differs from what this device has (undefined: never saved).
    const cloudNow: Record<string, string | null | undefined> = {};
    for (const key of deps.keys) {
      const entry = pulled.entries[key];
      cloudNow[key] = entry ? entry.value : base ? (base.values[key] ?? null) : undefined;
      if (!entry) {
        merged[key] = local[key];
        continue;
      }
      // A device joining for the first time lets the cloud's copy win ties.
      const localIsNewer = base !== null && (base.changedAt[key] ?? 0) > entry.at;
      merged[key] = mergeSaved(base ? (base.values[key] ?? null) : undefined, local[key], entry.value, localIsNewer);
    }
    const incoming = deps.keys.filter((key) => merged[key] !== local[key]);
    const outgoing = deps.keys.filter((key) => merged[key] !== (cloudNow[key] ?? null));
    if (incoming.length > 0 && !deps.canApply()) return { kind: "waiting" };

    let version = pulled.version;
    if (outgoing.length > 0) {
      const changedAt = deps.loadBase()?.changedAt ?? {};
      const entries = Object.fromEntries(outgoing.map((key) => [key, { value: merged[key], at: changedAt[key] ?? deps.now() }]));
      const pushed = await deps.request<PushAnswer>("/data/push", { baseVersion: pulled.version, entries });
      if (!pushed.ok) {
        if (pushed.conflict) continue;
        throw new Error(pushed.error ?? "The cloud didn't take the changes.");
      }
      version = pushed.version;
    }

    // Anything saved here while waiting on the cloud is kept, and goes out next round. If the other
    // device changed it too, the two are merged now: left alone, the next round would treat what
    // was saved here as replacing the merged copy and erase the other device's change (found by an
    // independent review, 2026-11-11).
    const changedMeanwhile = deps.keys.filter((key) => deps.read(key) !== local[key]);
    const applied: string[] = [];
    for (const key of incoming) {
      if (!changedMeanwhile.includes(key)) {
        deps.write(key, merged[key]);
        applied.push(key);
        continue;
      }
      const savedMeanwhile = deps.read(key);
      const combined = mergeSaved(local[key], savedMeanwhile, merged[key], true);
      if (combined !== savedMeanwhile) {
        deps.write(key, combined);
        applied.push(key);
      }
    }
    const pending = deps.loadBase()?.changedAt ?? {};
    deps.saveBase({
      version,
      values: merged,
      changedAt: Object.fromEntries(changedMeanwhile.map((key) => [key, pending[key] ?? deps.now()])),
    });
    return { kind: "synced", incoming: applied, sent: outgoing };
  }
  throw new Error("The other device kept saving at the same moment. It'll try again shortly.");
}
