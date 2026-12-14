// Flashcard decks and the rules for studying them.

import type { CardProgress } from "./review";

export interface Flashcard {
  term: string;
  definition: string;
}

export interface Deck {
  id: string;
  name: string;
  createdAt: number;
  cards: Flashcard[];
  // Smarter-review progress for each card, keyed by cardKey (see review.ts).
  progress?: Record<string, CardProgress>;
}

// Cards still to learn, in the order they'll be shown (as indexes into deck.cards).
export interface StudySession {
  queue: number[];
  total: number;
}

export function isFlashcard(value: unknown): value is Flashcard {
  const card = value as Partial<Flashcard> | null;
  return typeof card?.term === "string" && typeof card.definition === "string" && card.term.trim() !== "" && card.definition.trim() !== "";
}

export function isDeck(value: unknown): value is Deck {
  const deck = value as Partial<Deck> | null;
  return typeof deck?.id === "string" && typeof deck.name === "string" && typeof deck.createdAt === "number" && Array.isArray(deck.cards) && deck.cards.every(isFlashcard);
}

export function startSession(deck: Deck, random: () => number = Math.random): StudySession {
  const queue = deck.cards.map((_, index) => index);
  // Fisher–Yates shuffle, so the order is different each time.
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  return { queue, total: queue.length };
}

// "Got it" removes the current card; "Again" sends it to the back so it comes up later.
export function answerCard(session: StudySession, gotIt: boolean): StudySession {
  const [current, ...rest] = session.queue;
  if (current === undefined) {
    return session;
  }
  return { ...session, queue: gotIt ? rest : [...rest, current] };
}

export function learnedCount(session: StudySession): number {
  return session.total - session.queue.length;
}
