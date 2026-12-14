// A record of finished focus sessions, and the stats shown in the Focus tab.

export interface FocusSession {
  endedAt: number; // ms
  minutes: number;
  // The class of the assignment being worked on, or "" for anything else.
  course: string;
}

export interface FocusStats {
  todayMinutes: number;
  weekMinutes: number;
  // This week's minutes per class, most first. "" is work not tied to a class.
  byCourse: { course: string; minutes: number }[];
  // Days in a row with at least one session, ending today (or yesterday, if today has none yet).
  streak: number;
  focusedToday: boolean;
}

// Old sessions are dropped so the saved list stays small.
export const KEEP_DAYS = 120;
const DAY_MS = 86_400_000;

function startOfDay(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function daysBefore(day: number, count: number): number {
  const date = new Date(day);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - count).getTime();
}

// Weeks start on Monday, like the week calendar.
function startOfWeek(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
}

export function recordSession(sessions: FocusSession[], session: FocusSession): FocusSession[] {
  const oldest = session.endedAt - KEEP_DAYS * DAY_MS;
  return [...sessions.filter((saved) => saved.endedAt >= oldest), session];
}

export function focusStats(sessions: FocusSession[], now: Date): FocusStats {
  const today = startOfDay(now.getTime());
  const weekStart = startOfWeek(now);
  const thisWeek = sessions.filter((session) => session.endedAt >= weekStart);
  const perCourse = new Map<string, number>();
  for (const session of thisWeek) perCourse.set(session.course, (perCourse.get(session.course) ?? 0) + session.minutes);

  const days = new Set(sessions.map((session) => startOfDay(session.endedAt)));
  const focusedToday = days.has(today);
  let streak = 0;
  for (let day = focusedToday ? today : daysBefore(today, 1); days.has(day); day = daysBefore(day, 1)) streak++;

  return {
    todayMinutes: sessions.filter((session) => session.endedAt >= today).reduce((sum, session) => sum + session.minutes, 0),
    weekMinutes: thisWeek.reduce((sum, session) => sum + session.minutes, 0),
    byCourse: [...perCourse].map(([course, minutes]) => ({ course, minutes })).sort((a, b) => b.minutes - a.minutes),
    streak,
    focusedToday,
  };
}

export function sanitizeSessions(raw: unknown): FocusSession[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is FocusSession => {
    const session = item as Partial<FocusSession> | null;
    return (
      typeof session?.endedAt === "number" &&
      Number.isFinite(session.endedAt) &&
      typeof session.minutes === "number" &&
      session.minutes > 0 &&
      session.minutes <= 240 &&
      typeof session.course === "string"
    );
  });
}
