import { describe, expect, it } from "vitest";
import type { Deck } from "./decks";
import { isTypedAnswerCorrect, makeQuiz, QUIZ_LENGTH, scorePercent } from "./quiz";

function deckOf(count: number): Deck {
  return {
    id: "d",
    name: "CHEM 202",
    createdAt: 0,
    cards: Array.from({ length: count }, (_, i) => ({ term: `Term ${i}`, definition: `Definition ${i}` })),
  };
}

describe("makeQuiz", () => {
  it("asks up to 10 questions, each card at most once, mixing both kinds", () => {
    const quiz = makeQuiz(deckOf(14));
    expect(quiz).toHaveLength(QUIZ_LENGTH);
    expect(new Set(quiz.map((q) => q.card.term)).size).toBe(QUIZ_LENGTH);
    expect(quiz.some((q) => q.kind === "choice")).toBe(true);
    expect(quiz.some((q) => q.kind === "typed")).toBe(true);
  });

  it("gives multiple-choice questions the right answer plus up to 3 different wrong ones", () => {
    for (const question of makeQuiz(deckOf(6))) {
      if (question.kind === "choice") {
        expect(question.options).toContain(question.card.definition);
        expect(question.options).toHaveLength(4);
        expect(new Set(question.options).size).toBe(4);
      }
    }
  });

  it("uses only typed questions when a deck is too small for wrong answers", () => {
    const quiz = makeQuiz(deckOf(2));
    expect(quiz).toHaveLength(2);
    expect(quiz.every((q) => q.kind === "typed")).toBe(true);
  });
});

describe("isTypedAnswerCorrect", () => {
  it("ignores capitals, punctuation, spacing, and a leading article", () => {
    expect(isTypedAnswerCorrect("  the LIMITING reagent! ", "Limiting reagent")).toBe(true);
    expect(isTypedAnswerCorrect("Hess's law", "Hess’s Law")).toBe(true);
  });

  it("forgives small typos but not wrong answers", () => {
    expect(isTypedAnswerCorrect("molarty", "Molarity")).toBe(true);
    expect(isTypedAnswerCorrect("electronegatvity", "Electronegativity")).toBe(true);
    expect(isTypedAnswerCorrect("molality", "Molarity", ["Molality", "Mole"])).toBe(false);
    expect(isTypedAnswerCorrect("mole", "Mol")).toBe(false);
    expect(isTypedAnswerCorrect("", "Mole")).toBe(false);
  });
});

describe("scorePercent", () => {
  it("rounds to a whole percent", () => {
    expect(scorePercent(7, 9)).toBe(78);
    expect(scorePercent(0, 0)).toBe(0);
  });
});
