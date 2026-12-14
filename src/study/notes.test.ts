import { describe, expect, it } from "vitest";
import type { Deck } from "./decks";
import type { StickyNote } from "./notes";
import { addToNotesDeck, arrangeByDate, clampPosition, flashcardsFromNotes, freeSpot, NOTE_WIDTH, notesByClass, sanitizeNotes } from "./notes";

function note(id: string, createdAt: number, x = 0, y = 0): StickyNote {
  return { id, course: "CHEM 202", title: "", text: "", color: "yellow", x, y, createdAt, updatedAt: createdAt };
}

describe("arranging notes", () => {
  it("lines notes up newest first in as many columns as fit", () => {
    const arranged = arrangeByDate([note("old", 1), note("new", 3), note("middle", 2)], 500);
    expect(arranged.map((n) => n.id)).toEqual(["new", "middle", "old"]);
    expect(arranged[0].y).toBe(arranged[1].y); // two columns fit in 500px
    expect(arranged[2].y).toBeGreaterThan(arranged[0].y);
  });

  it("puts a new note in the first empty spot", () => {
    const first = freeSpot([], 800);
    const second = freeSpot([{ ...note("a", 1), ...first }], 800);
    expect(second.x).toBeGreaterThan(first.x);
    expect(second.y).toBe(first.y);
  });

  it("keeps a dragged note on the board", () => {
    expect(clampPosition(-40, -10, 600)).toEqual({ x: 0, y: 0 });
    expect(clampPosition(900, 50, 600)).toEqual({ x: 600 - NOTE_WIDTH, y: 50 });
  });
});

describe("flashcards from notes", () => {
  it("adds every definition line and counts plain-note lines as skipped", () => {
    const { cards, skippedLines } = flashcardsFromNotes([
      "Lecture 12 - review for exam\nMolarity: moles of solute per liter\nRemember to bring a calculator",
      "A catalyst is something that speeds up a reaction.\n\nAsk the TA about problem 4",
    ]);
    expect(cards.map((c) => c.term)).toEqual(["Molarity", "Catalyst"]);
    expect(skippedLines).toBe(3);
  });

  it("puts cards in the class's notes deck, making it if needed, without duplicates", () => {
    const molarity = { term: "Molarity", definition: "Moles of solute per liter" };
    const catalyst = { term: "Catalyst", definition: "Speeds up a reaction" };
    const first = addToNotesDeck([], "CHEM 202", [molarity], "deck-1", 5);
    expect(first.decks).toEqual([{ id: "deck-1", name: "CHEM 202 notes", createdAt: 5, cards: [molarity] }]);
    const second = addToNotesDeck(first.decks, "CHEM 202", [{ ...molarity, term: "molarity" }, catalyst], "deck-2", 6);
    expect(second.decks).toHaveLength(1);
    expect((second.decks[0] as Deck).cards.map((c) => c.term)).toEqual(["Molarity", "Catalyst"]);
    expect([second.added, second.duplicates]).toEqual([1, 1]);
  });

  it("doesn't make an empty deck when nothing was found", () => {
    expect(addToNotesDeck([], "", [], "deck", 1).decks).toEqual([]);
    expect(addToNotesDeck([], "", [], "deck", 1).deckName).toBe("General notes");
  });
});

describe("chosen notes", () => {
  it("keep each note's class, so cards go to the right deck", () => {
    const chem = { ...note("a", 1), course: "CHEM 202", text: "Buffer: resists pH change" };
    const math = { ...note("b", 2), course: "MATH 231", text: "Series: a sum of terms" };
    const chem2 = { ...note("c", 3), course: "CHEM 202", title: "Lecture 14", text: "Keq: ratio of products to reactants" };
    expect(notesByClass([chem, math, chem2])).toEqual([
      { course: "CHEM 202", texts: ["Buffer: resists pH change", "Keq: ratio of products to reactants"] },
      { course: "MATH 231", texts: ["Series: a sum of terms"] },
    ]);
  });
});

describe("sanitizeNotes", () => {
  it("keeps good notes and drops broken ones", () => {
    const good = note("a", 1, 10, 20);
    expect(sanitizeNotes([good, { id: "b" }, null, { ...good, id: "c", color: "purple" }])).toEqual([good, { ...good, id: "c", color: "yellow" }]);
    expect(sanitizeNotes("nope")).toEqual([]);
  });

  it("gives notes saved before titles existed an empty title", () => {
    const { title: _unused, ...withoutTitle } = note("old", 1);
    expect(sanitizeNotes([withoutTitle])[0].title).toBe("");
  });
});
