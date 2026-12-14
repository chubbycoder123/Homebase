// Merging the laptop's and phone's saved data (see dataSync.ts). Each saved piece is compared with
// the last copy both devices agreed on (the "base"). A change on only one side wins. When both
// sides changed, lists and settings are merged item by item, so both devices' check-offs, notes,
// and so on are kept; only edits to the very same item go to the newer change (Ryan's choice,
// 2026-11-06).

// Two values hold the same thing (undefined means "not saved").
function same(a: unknown, b: unknown): boolean {
  return a === b || (a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type ListKind = "empty" | "plain" | "ids" | "other";

// Lists are merged as sets (like checked-off ids) or by each item's id (like notes).
function listKind(list: unknown[]): ListKind {
  if (list.length === 0) return "empty";
  if (list.every((item) => typeof item === "string" || typeof item === "number")) return "plain";
  if (list.every((item) => isRecord(item) && (typeof item.id === "string" || typeof item.id === "number"))) return "ids";
  return "other";
}

// The kind all three lists share, or null when they don't agree (or one isn't a list).
function sharedListKind(base: unknown, local: unknown, remote: unknown): "plain" | "ids" | null {
  const lists = [local, remote, ...(base === undefined ? [] : [base])];
  if (!lists.every(Array.isArray)) return null;
  const kinds = new Set((lists as unknown[][]).map(listKind));
  kinds.delete("empty");
  if (kinds.size === 0) return "plain";
  const [kind] = kinds;
  return kinds.size === 1 && (kind === "plain" || kind === "ids") ? kind : null;
}

// Keeps what either side added, drops what either side removed, in the newer side's order.
function mergeSets(base: unknown[] | undefined, local: unknown[], remote: unknown[], localIsNewer: boolean): unknown[] {
  const key = (item: unknown) => JSON.stringify(item);
  const inBase = new Set((base ?? []).map(key));
  const inLocal = new Set(local.map(key));
  const inRemote = new Set(remote.map(key));
  const [newer, older] = localIsNewer ? [local, remote] : [remote, local];
  const seen = new Set<string>();
  const merged: unknown[] = [];
  for (const item of [...newer, ...older]) {
    const id = key(item);
    if (seen.has(id)) continue;
    seen.add(id);
    const kept = inBase.has(id) ? inLocal.has(id) && inRemote.has(id) : true;
    if (kept) merged.push(item);
  }
  return merged;
}

function byId(list: unknown[] | undefined): Map<string, unknown> {
  return new Map((list ?? []).map((item) => [String((item as { id: string | number }).id), item]));
}

// Merges each item with the same id on its own, in the newer side's order.
function mergeIdLists(base: unknown[] | undefined, local: unknown[], remote: unknown[], localIsNewer: boolean): unknown[] {
  const baseItems = byId(base);
  const localItems = byId(local);
  const remoteItems = byId(remote);
  const [newer, older] = localIsNewer ? [localItems, remoteItems] : [remoteItems, localItems];
  const merged: unknown[] = [];
  for (const id of new Set([...newer.keys(), ...older.keys()])) {
    const item = mergeValue(baseItems.get(id), localItems.get(id), remoteItems.get(id), localIsNewer);
    if (item !== undefined) merged.push(item);
  }
  return merged;
}

function mergeRecords(base: Record<string, unknown> | undefined, local: Record<string, unknown>, remote: Record<string, unknown>, localIsNewer: boolean): Record<string, unknown> {
  const [newer, older] = localIsNewer ? [local, remote] : [remote, local];
  const merged: Record<string, unknown> = {};
  for (const name of new Set([...Object.keys(newer), ...Object.keys(older)])) {
    const value = mergeValue(base?.[name], local[name], remote[name], localIsNewer);
    if (value !== undefined) merged[name] = value;
  }
  return merged;
}

// The three-way merge of one value; undefined means not saved (or removed).
export function mergeValue(base: unknown, local: unknown, remote: unknown, localIsNewer: boolean): unknown {
  if (same(local, remote)) return local;
  if (same(local, base)) return remote;
  if (same(remote, base)) return local;
  // Both sides changed it.
  const listKindOfAll = sharedListKind(base, local, remote);
  if (listKindOfAll === "plain") return mergeSets(base as unknown[] | undefined, local as unknown[], remote as unknown[], localIsNewer);
  if (listKindOfAll === "ids") return mergeIdLists(base as unknown[] | undefined, local as unknown[], remote as unknown[], localIsNewer);
  if (isRecord(local) && isRecord(remote) && (base === undefined || isRecord(base))) return mergeRecords(base, local, remote, localIsNewer);
  return localIsNewer ? local : remote;
}

function parse(text: string | null | undefined): { ok: true; value: unknown } | { ok: false } {
  if (text === null || text === undefined) return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

// Merges one saved piece as the app stores it (text, or null when not saved). The base is undefined
// on a device that has never synced.
export function mergeSaved(base: string | null | undefined, local: string | null, remote: string | null, localIsNewer: boolean): string | null {
  if (local === remote) return local;
  if (local === (base ?? null)) return remote;
  if (remote === (base ?? null)) return local;
  const [parsedBase, parsedLocal, parsedRemote] = [parse(base), parse(local), parse(remote)];
  // Plain text (like the Canvas link) can't be merged, so the newer one wins.
  if (!parsedBase.ok || !parsedLocal.ok || !parsedRemote.ok) return localIsNewer ? local : remote;
  const merged = mergeValue(parsedBase.value, parsedLocal.value, parsedRemote.value, localIsNewer);
  if (merged === undefined) return null;
  // Keep the exact text when one side already has it.
  if (same(merged, parsedLocal.value)) return local;
  if (same(merged, parsedRemote.value)) return remote;
  return JSON.stringify(merged);
}
