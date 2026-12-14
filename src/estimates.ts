// How long each assignment will take, and how much work lands on each of the next few days.

import type { Assignment } from "./assignments";

// Minutes, keyed by assignment id.
export type Estimates = Record<string, number>;

export const ESTIMATE_OPTIONS = [15, 30, 60, 90, 120, 180, 240];
// A day with more than this much estimated work gets a warning.
export const BUSY_DAY_MINUTES = 4 * 60;

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function sanitizeEstimates(raw: unknown): Estimates {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, minutes]) => ESTIMATE_OPTIONS.includes(minutes as number))) as Estimates;
}

export interface DayLoad {
  day: Date; // midnight
  minutes: number;
  // Unfinished assignments due that day without an estimate.
  unestimated: number;
}

// The estimated work due on each of the `days` days starting today, counting unfinished work only.
export function dayLoads(assignments: Assignment[], estimates: Estimates, doneIds: Set<string>, now: Date, days = 7): DayLoad[] {
  const loads: DayLoad[] = [];
  for (let offset = 0; offset < days; offset++) {
    loads.push({ day: new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset), minutes: 0, unestimated: 0 });
  }
  for (const assignment of assignments) {
    if (doneIds.has(assignment.id) || assignment.due < now) continue;
    const load = loads.find(({ day }) => day.getFullYear() === assignment.due.getFullYear() && day.getMonth() === assignment.due.getMonth() && day.getDate() === assignment.due.getDate());
    if (!load) continue;
    const minutes = estimates[assignment.id];
    if (minutes) load.minutes += minutes;
    else load.unestimated += 1;
  }
  return loads;
}
