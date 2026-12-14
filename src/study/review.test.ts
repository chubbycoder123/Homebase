import { describe, expect, it } from "vitest";
import type { Deck } from "./decks";
import { cardKey, describeNextReview, dueCards, isDue, MAX_BOX, nextDueAt, review, reviewSession, sanitizeProgress } from "./review";

const MONDAY = new Date(2026, 9, 12, 15, 0);
const day = (offset: number, hour = 0) => new Date(2026, 9, 12 + offset, hour, 0);

describe("review", () => {
  it("moves a card up a box each time you get it, waiting longer each time", () => {
    let progress = review(undefined, true, MONDAY);
    expect(progress).toEqual({ box: 1, dueAt: day(1).getTime() });
    progress = review(progress, true, MONDAY);
    expect(progress).toEqual({ box: 2, dueAt: day(3).getTime() });
    progress = review(progress, true, MONDAY);
    expect(progress).toEqual({ box: 3, dueAt: day(7).getTime() });
  });

  it("sends a missed card back to box 0, due again right away", () => {
    expect(review({ box: 4, dueAt: 0 }, false, MONDAY)).toEqual({ box: 0, dueAt: MONDAY.getTime() });
  });

  it("never goes past the last box (a month)", () => {
    expect(review({ box: MAX_BOX, dueAt: 0 }, true, MONDAY).box).toBe(MAX_BOX);
  });

  it("treats a card due any time today as due now", () => {
    expect(isDue({ box: 1, dueAt: day(0, 22).getTime() }, MONDAY)).toBe(true);
    expect(isDue({ box: 1, dueAt: day(1).getTime() }, MONDAY)).toBe(false);
    expect(isDue(undefined, MONDAY)).toBe(true);
  });
});

describe("dueCards", () => {
  const card = (term: string) => ({ term, definition: `${term} definition` });
  const deck: Deck = {
    id: "d",
    name: "CHEM",
    createdAt: 0,
    cards: [card("Learned"), card("New"), card("Missed"), card("Due again")],
    progress: {
      learned: { box: 3, dueAt: day(5).getTime() },
      missed: { box: 0, dueAt: day(0, 9).getTime() },
      "due again": { box: 2, dueAt: day(-1).getTime() },
    },
  };

  it("shows only cards due today: missed first, then new, then the rest", () => {
    expect(dueCards(deck, MONDAY).map((c) => c.term)).toEqual(["Missed", "New", "Due again"]);
  });

  it("knows when the next card not due today comes back", () => {
    expect(nextDueAt(deck, MONDAY)).toBe(day(5).getTime());
    expect(nextDueAt({ ...deck, progress: {} }, MONDAY)).toBeNull();
  });

  it("starts a session with just the due cards, in order", () => {
    expect(reviewSession(deck, MONDAY)).toEqual({ queue: [2, 1, 3], total: 3 });
  });

  it("finds progress by term regardless of capitals", () => {
    expect(cardKey(card("  Hess's Law "))).toBe("hess's law");
  });
});

describe("sanitizeProgress", () => {
  it("keeps valid progress and drops broken entries", () => {
    expect(sanitizeProgress({ a: { box: 2, dueAt: 5 }, b: { box: 9, dueAt: 5 }, c: { box: 1 }, d: null })).toEqual({ a: { box: 2, dueAt: 5 } });
    expect(sanitizeProgress("nonsense")).toEqual({});
  });
});

describe("describeNextReview", () => {
  it("says today, tomorrow, or the date", () => {
    expect(describeNextReview(day(0, 20).getTime(), MONDAY)).toBe("today");
    expect(describeNextReview(day(1).getTime(), MONDAY)).toBe("tomorrow");
    expect(describeNextReview(day(7).getTime(), MONDAY)).toMatch(/Oct/);
  });
});
