// ☰ More → 🩺 Health: a record of what the app did in the background (loading Canvas, checking
// email, syncing, the cloud's 5-minute runs) and anything that went wrong or was slow, so problems
// that would otherwise go unnoticed can be seen later. It stays on this device: it isn't synced or
// backed up, and messages are cleaned so no link, key, or token is ever kept.

export type HealthSource = "canvas" | "email" | "sync" | "cloud" | "app";
export type HealthLevel = "ok" | "warn" | "error";

export interface HealthEvent {
  at: number;
  source: HealthSource;
  level: HealthLevel;
  message: string;
  // Repeats of the same result are counted on one line instead of filling the log.
  count: number;
  // When the first of those repeats happened.
  since: number;
  // How long the check took, in milliseconds, and the slowest of its repeats (2026-11-11).
  ms?: number;
  slowestMs?: number;
}

export const HEALTH_LOG_LIMIT = 200;
const SOURCES: readonly HealthSource[] = ["canvas", "email", "sync", "cloud", "app"];
const LEVELS: readonly HealthLevel[] = ["ok", "warn", "error"];
const MESSAGE_LIMIT = 200;
// Longer than this isn't a real duration (a laptop asleep mid-check, or damaged data).
const LONGEST_CHECK_MS = 10 * 60_000;

function duration(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= LONGEST_CHECK_MS ? Math.round(value) : undefined;
}

// Takes out links (a Canvas feed link is as private as a password) and anything that looks like a
// key or token, and keeps the message short.
export function cleanMessage(text: string): string {
  const cleaned = text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[link]")
    .replace(/\b(?:Bearer\s+)?[A-Za-z0-9_\-]{32,}\b/g, "[hidden]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > MESSAGE_LIMIT ? `${cleaned.slice(0, MESSAGE_LIMIT - 1)}…` : cleaned;
}

export function sanitizeHealthLog(raw: unknown): HealthEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (event): event is HealthEvent =>
        typeof event === "object" &&
        event !== null &&
        Number.isFinite(event.at) &&
        SOURCES.includes(event.source) &&
        LEVELS.includes(event.level) &&
        typeof event.message === "string",
    )
    .map((event) => ({
      at: event.at,
      source: event.source,
      level: event.level,
      message: cleanMessage(event.message),
      count: Number.isInteger(event.count) && event.count > 0 ? event.count : 1,
      since: Number.isFinite(event.since) ? event.since : event.at,
      ...withDuration(duration(event.ms), duration(event.slowestMs)),
    }))
    .slice(0, HEALTH_LOG_LIMIT);
}

// The time a check took, and the slowest of its repeats.
function withDuration(ms: number | undefined, slowestMs: number | undefined): Pick<HealthEvent, "ms" | "slowestMs"> {
  if (ms === undefined) return {};
  return { ms, slowestMs: Math.max(ms, slowestMs ?? ms) };
}

// Adds an event, newest first. If the last event from the same place had the same result (any
// success, or the same problem), that line is updated and counted instead of adding another.
export function addHealthEvent(log: readonly HealthEvent[], source: HealthSource, level: HealthLevel, message: string, at: number, ms?: number): HealthEvent[] {
  const cleaned = cleanMessage(message);
  const took = duration(ms);
  const previousIndex = log.findIndex((event) => event.source === source);
  const previous = previousIndex >= 0 ? log[previousIndex] : undefined;
  if (previous && previous.level === level && (level === "ok" || previous.message === cleaned)) {
    const updated = { source, level, since: previous.since, at, message: cleaned, count: previous.count + 1, ...withDuration(took, previous.slowestMs) };
    return [updated, ...log.slice(0, previousIndex), ...log.slice(previousIndex + 1)];
  }
  return [{ at, source, level, message: cleaned, count: 1, since: at, ...withDuration(took, undefined) }, ...log].slice(0, HEALTH_LOG_LIMIT);
}

export function latestFrom(log: readonly HealthEvent[], source: HealthSource): HealthEvent | undefined {
  return log.find((event) => event.source === source);
}
