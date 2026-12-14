// Pinned and snoozed emails. Each keeps a copy of the email, because the app only fetches the last
// two weeks of mail: a pinned email has to stay after that, and a snoozed one has to come back.

import type { EmailSummary } from "./classify";

export interface SavedEmail {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  date: number; // ms
  link: string;
}

export interface EmailPin {
  email: SavedEmail;
  pinnedAt: number;
}

export interface EmailSnooze {
  email: SavedEmail;
  // When it comes back. After that it's listed again like a recent email for RETURNED_DAYS.
  until: number;
}

export const RETURNED_DAYS = 14;
const DAY_MS = 86_400_000;

export function toSaved(email: EmailSummary): SavedEmail {
  return { id: email.id, from: email.from, subject: email.subject, snippet: email.snippet, date: email.date.getTime(), link: email.link };
}

export function fromSaved(saved: SavedEmail): EmailSummary {
  return { ...saved, date: new Date(saved.date) };
}

export function pinEmail(pins: EmailPin[], email: EmailSummary, now: Date): EmailPin[] {
  return [{ email: toSaved(email), pinnedAt: now.getTime() }, ...pins.filter((pin) => pin.email.id !== email.id)];
}

export function unpinEmail(pins: EmailPin[], id: string): EmailPin[] {
  return pins.filter((pin) => pin.email.id !== id);
}

export function snoozeEmail(snoozes: EmailSnooze[], email: EmailSummary, until: number): EmailSnooze[] {
  return [...snoozes.filter((snooze) => snooze.email.id !== email.id), { email: toSaved(email), until }];
}

// "Bring back now": the snooze ends, and the email is listed again.
export function wakeEmail(snoozes: EmailSnooze[], id: string, now: Date): EmailSnooze[] {
  return snoozes.map((snooze) => (snooze.email.id === id ? { ...snooze, until: Math.min(snooze.until, now.getTime()) } : snooze));
}

export function isEmailSnoozed(snoozes: EmailSnooze[], id: string, now: Date): boolean {
  return snoozes.some((snooze) => snooze.email.id === id && snooze.until > now.getTime());
}

// Emails whose snooze has ended, to list along with recent mail (they may be older than two weeks).
export function returnedEmails(snoozes: EmailSnooze[], now: Date): EmailSummary[] {
  return snoozes.filter((snooze) => snooze.until <= now.getTime()).map((snooze) => fromSaved(snooze.email));
}

// Forgets snoozes that ended more than RETURNED_DAYS ago.
export function pruneSnoozes(snoozes: EmailSnooze[], now: Date): EmailSnooze[] {
  return snoozes.filter((snooze) => snooze.until > now.getTime() - RETURNED_DAYS * DAY_MS);
}

function isSavedEmail(value: unknown): value is SavedEmail {
  const email = value as Partial<SavedEmail> | null;
  return (
    typeof email?.id === "string" &&
    typeof email.from === "string" &&
    typeof email.subject === "string" &&
    typeof email.snippet === "string" &&
    typeof email.date === "number" &&
    Number.isFinite(email.date) &&
    typeof email.link === "string" &&
    email.link.startsWith("https://")
  );
}

export function sanitizePins(raw: unknown): EmailPin[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is EmailPin => isSavedEmail((item as EmailPin | null)?.email) && typeof (item as EmailPin).pinnedAt === "number");
}

export function sanitizeEmailSnoozes(raw: unknown): EmailSnooze[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is EmailSnooze => {
    const snooze = item as EmailSnooze | null;
    return isSavedEmail(snooze?.email) && typeof snooze.until === "number" && Number.isFinite(snooze.until);
  });
}
