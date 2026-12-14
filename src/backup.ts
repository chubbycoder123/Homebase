// Backing up everything the app has saved into one file, and restoring it later (or on another
// computer). The file holds the saved values exactly as stored; each part of the app still checks
// them when it loads, so a damaged value can't break the app.

const APP_NAME = "coursework-dashboard";
const VERSION = 1;

export interface Backup {
  app: typeof APP_NAME;
  version: number;
  savedAt: number;
  data: Record<string, string>;
}

export function makeBackup(keys: readonly string[], read: (key: string) => string | null, now: Date): Backup {
  const data: Record<string, string> = {};
  for (const key of keys) {
    const value = read(key);
    if (value !== null) data[key] = value;
  }
  return { app: APP_NAME, version: VERSION, savedAt: now.getTime(), data };
}

export function backupFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `homebase-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

// Returns the backup, or a message saying why the file can't be used. Keys the app doesn't know
// are dropped.
export function parseBackup(text: string, keys: readonly string[]): Backup | string {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return "That file isn't a Homebase backup.";
  }
  const file = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  if (file.app !== APP_NAME || typeof file.data !== "object" || file.data === null) {
    return "That file isn't a Homebase backup.";
  }
  if (typeof file.version !== "number" || file.version > VERSION) {
    return "That backup is from a newer version of the app.";
  }
  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(file.data)) {
    if (keys.includes(key) && typeof value === "string") data[key] = value;
  }
  const savedAt = typeof file.savedAt === "number" && Number.isFinite(file.savedAt) ? file.savedAt : 0;
  return { app: APP_NAME, version: VERSION, savedAt, data };
}

function countOf(backup: Backup, key: string): number {
  try {
    const value: unknown = JSON.parse(backup.data[key] ?? "[]");
    return Array.isArray(value) ? value.length : 0;
  } catch {
    return 0;
  }
}

// A short list of what's inside, so you can tell backups apart before restoring one.
export function backupSummary(backup: Backup): string[] {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  const counts: [string, string][] = [
    ["stickyNotes", "sticky note"],
    ["flashcardDecks", "flashcard deck"],
    ["manualAssignments", "added assignment"],
    ["bigEvents", "big event"],
  ];
  for (const [key, word] of counts) {
    const n = countOf(backup, key);
    if (n > 0) parts.push(plural(n, word));
  }
  if (backup.data.canvasFeedUrl) parts.push("your Canvas link");
  if (backup.data.theme || backup.data.themePhoto) parts.push("your theme");
  return parts;
}

// Replaces everything saved with the backup's contents. If the browser refuses a write (usually
// because a big background photo doesn't fit), everything is put back the way it was and false is
// returned.
export function restoreBackup(
  backup: Backup,
  keys: readonly string[],
  read: (key: string) => string | null,
  write: (key: string, value: string | null) => boolean,
): boolean {
  const before = new Map(keys.map((key) => [key, read(key)]));
  for (const key of keys) {
    if (!write(key, backup.data[key] ?? null)) {
      for (const [oldKey, oldValue] of before) write(oldKey, oldValue);
      return false;
    }
  }
  return true;
}
