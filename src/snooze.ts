// Snoozing hides an unfinished assignment until a chosen day, so it stops cluttering today's list
// without being marked done.

// When each snoozed assignment comes back (a time in ms), keyed by assignment id.
export type Snoozes = Record<string, number>;

// Snoozing is limited to a few weeks so nothing gets lost.
export const MAX_SNOOZE_DAYS = 30;

export function sanitizeSnoozes(raw: unknown): Snoozes {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, until]) => typeof until === "number" && Number.isFinite(until))) as Snoozes;
}

// Only the snoozes that haven't ended yet.
export function activeSnoozes(snoozes: Snoozes, now: Date): Snoozes {
  return Object.fromEntries(Object.entries(snoozes).filter(([, until]) => until > now.getTime()));
}

export function isSnoozed(snoozes: Snoozes, id: string, now: Date): boolean {
  return (snoozes[id] ?? 0) > now.getTime();
}

// The start of the day after `now`.
export function tomorrow(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}

// The start of a picked day (YYYY-MM-DD), or null if it isn't a day after today within the limit.
export function startOfPickedDay(day: string, now: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (date.getDate() !== Number(match[3])) return null;
  const latest = new Date(now.getFullYear(), now.getMonth(), now.getDate() + MAX_SNOOZE_DAYS).getTime();
  return date.getTime() >= tomorrow(now) && date.getTime() <= latest ? date.getTime() : null;
}
