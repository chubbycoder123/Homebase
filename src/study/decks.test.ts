import { describe, expect, it } from "vitest";
import type { Deck } from "./decks";
import { answerCard, isDeck, learnedCount, startSession } from "./decks";

const deck: Deck = {
  id: "d1",
  name: "CHEM 202",
  createdAt: 0,
  cards: [
    { term: "Mole", definition: "6.022 × 10²³ particles." },
    { term: "Molarity", definition: "Moles of solute per liter of solution." },
    { term: "Limiting reagent", definition: "The reactant used up first." },
  ],
};

describe("studying a deck", () => {
  it("shows every card once, in a shuffled order", () => {
    const session = startSession(deck, () => 0);
    expect([...session.queue].sort()).toEqual([0, 1, 2]);
    expect(session.queue).not.toEqual([0, 1, 2]);
  });

  it("puts a missed card at the back and finishes when every card is learned", () => {
    let session = { queue: [0, 1, 2], total: 3 };
    session = answerCard(session, false); // missed card 0
    expect(session.queue).toEqual([1, 2, 0]);
    session = answerCard(answerCard(answerCard(session, true), true), true);
    expect(session.queue).toEqual([]);
    expect(learnedCount(session)).toBe(3);
  });
});

describe("saved decks", () => {
  it("rejects damaged data instead of crashing the Study tab", () => {
    expect(isDeck(deck)).toBe(true);
    expect(isDeck({ ...deck, cards: [{ term: "Mole" }] })).toBe(false);
    expect(isDeck(null)).toBe(false);
  });
});
