// Smarter review (spaced repetition, Leitner boxes): each card sits in a box from 0 to 5.
// "Got it" moves it up a box and "Again" sends it back to box 0. Higher boxes wait longer before
// the card is due again, so time goes to the cards you don't know yet.

import type { Deck, Flashcard, StudySession } from "./decks";

export interface CardProgress {
  box: number;
  dueAt: number; // ms since 1970
}

// Days to wait before a card in each box is due again.
export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
export const MAX_BOX = INTERVAL_DAYS.length - 1;
const DAY_MS = 24 * 60 * 60 * 1000;

// Progress is stored by term, so it survives cards being reordered.
export function cardKey(card: Flashcard): string {
  return card.term.trim().toLowerCase();
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function endOfDay(date: Date): number {
  return startOfDay(date) + DAY_MS - 1;
}

// New cards (never reviewed) are due right away.
export function isDue(progress: CardProgress | undefined, now: Date): boolean {
  return !progress || progress.dueAt <= endOfDay(now);
}

export function review(progress: CardProgress | undefined, gotIt: boolean, now: Date): CardProgress {
  if (!gotIt) {
    return { box: 0, dueAt: now.getTime() };
  }
  const box = Math.min(MAX_BOX, (progress?.box ?? 0) + 1);
  return { box, dueAt: startOfDay(now) + INTERVAL_DAYS[box] * DAY_MS };
}

// The cards due today: ones you missed first, then new ones, then the rest by how overdue they are.
export function dueCards(deck: Deck, now: Date): Flashcard[] {
  const progress = deck.progress ?? {};
  const rank = (card: Flashcard) => {
    const p = progress[cardKey(card)];
    return p === undefined ? 1 : p.box === 0 ? 0 : 2;
  };
  return deck.cards
    .filter((card) => isDue(progress[cardKey(card)], now))
    .sort((a, b) => rank(a) - rank(b) || (progress[cardKey(a)]?.dueAt ?? 0) - (progress[cardKey(b)]?.dueAt ?? 0));
}

// When the next card that isn't due today becomes due, or null if every card is due.
export function nextDueAt(deck: Deck, now: Date): number | null {
  const later = deck.cards.map((card) => deck.progress?.[cardKey(card)]).filter((p): p is CardProgress => !isDue(p, now));
  return later.length === 0 ? null : Math.min(...later.map((p) => p.dueAt));
}

export function sanitizeProgress(raw: unknown): Record<string, CardProgress> {
  if (typeof raw !== "object" || raw === null) {
    return {};
  }
  const entries = Object.entries(raw as Record<string, unknown>).filter((entry): entry is [string, CardProgress] => {
    const p = entry[1] as Partial<CardProgress> | null;
    return Number.isInteger(p?.box) && (p!.box as number) >= 0 && (p!.box as number) <= MAX_BOX && typeof p!.dueAt === "number" && Number.isFinite(p!.dueAt);
  });
  return Object.fromEntries(entries);
}

// A study session with only today's due cards, in dueCards order.
export function reviewSession(deck: Deck, now: Date): StudySession {
  const queue = dueCards(deck, now).map((card) => deck.cards.indexOf(card));
  return { queue, total: queue.length };
}

// "today", "tomorrow", or a weekday and date, for when the next review is due.
export function describeNextReview(dueAt: number, now: Date): string {
  const days = Math.round((startOfDay(new Date(dueAt)) - startOfDay(now)) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return new Date(dueAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
