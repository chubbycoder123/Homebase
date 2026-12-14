// Quiz mode: turns a flashcard deck into a scored quiz that mixes multiple choice (pick the
// definition for a term) and typed answers (type the term for a definition).

import type { Deck, Flashcard } from "./decks";

export const QUIZ_LENGTH = 10;
const MAX_CHOICES = 4;

export type Question =
  | { kind: "choice"; card: Flashcard; options: string[] }
  | { kind: "typed"; card: Flashcard };

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Multiple choice needs at least 3 cards so there are wrong answers to choose from;
// smaller decks get typed questions only.
export function makeQuiz(deck: Deck, random: () => number = Math.random): Question[] {
  const cards = shuffled(deck.cards, random).slice(0, QUIZ_LENGTH);
  return cards.map((card, index) => {
    if (deck.cards.length < 3 || index % 2 === 1) {
      return { kind: "typed", card };
    }
    const wrong = shuffled(
      deck.cards.filter((other) => other.definition !== card.definition),
      random,
    )
      .slice(0, MAX_CHOICES - 1)
      .map((other) => other.definition);
    return { kind: "choice", card, options: shuffled([card.definition, ...wrong], random) };
  });
}

// Ignores capitals, punctuation, extra spaces, and a leading "a", "an", or "the".
function simplify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(a|an|the) /, "");
}

// The number of single-letter edits that turn one word into the other.
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

// A typed answer counts if it matches the term apart from small typos: one wrong letter for
// medium terms, two for longer ones. An answer that is exactly another card's term is wrong, even
// if it's one letter off ("molality" is not a typo for "molarity").
export function isTypedAnswerCorrect(answer: string, term: string, otherTerms: string[] = []): boolean {
  const given = simplify(answer);
  const expected = simplify(term);
  if (!given) {
    return false;
  }
  if (given === expected) {
    return true;
  }
  if (otherTerms.some((other) => simplify(other) === given)) {
    return false;
  }
  const allowed = expected.length <= 4 ? 0 : expected.length <= 8 ? 1 : 2;
  return editDistance(given, expected) <= allowed;
}

export function scorePercent(correct: number, total: number): number {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}
