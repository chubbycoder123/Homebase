import { describe, expect, it } from "vitest";
import { extractFlashcards } from "./extract";

describe("extractFlashcards", () => {
  it("finds definitions written with a colon, dash, or equals sign", () => {
    const notes = ["Mole: 6.022 x 10^23 particles", "- Molarity - moles of solute per liter", "2. Limiting reagent = the reactant used up first"].join("\n");
    expect(extractFlashcards(notes)).toEqual([
      { term: "Mole", definition: "6.022 x 10^23 particles" },
      { term: "Molarity", definition: "Moles of solute per liter" },
      { term: "Limiting reagent", definition: "The reactant used up first" },
    ]);
  });

  it("finds 'is a', 'means', and 'refers to' definitions inside paragraphs", () => {
    const notes = "We started chapter 4. Osmosis is the diffusion of water across a membrane. Entropy refers to the disorder of a system.";
    expect(extractFlashcards(notes)).toEqual([
      { term: "Osmosis", definition: "The diffusion of water across a membrane." },
      { term: "Entropy", definition: "The disorder of a system." },
    ]);
    expect(extractFlashcards("A catalyst means something that speeds up a reaction")).toEqual([
      { term: "Catalyst", definition: "Something that speeds up a reaction" },
    ]);
  });

  it("skips plain notes: reminders, headings, schedules, and links", () => {
    const notes = [
      "It is a good idea to review before the quiz.",
      "Office hours: 10:30 in Noyes 100",
      "Website: https://canvas.illinois.edu",
      "Docs - https://example.com/notes",
      "Lecture 12 - review for exam",
      "Week 3: stoichiometry",
      "Due: Friday",
      "Remember to bring your calculator and a pencil to every single lab section: required",
    ].join("\n");
    expect(extractFlashcards(notes)).toEqual([]);
  });

  it("finds 'is something' and 'is when' definitions", () => {
    expect(extractFlashcards("A catalyst is something that speeds up a reaction.")).toEqual([{ term: "Catalyst", definition: "Something that speeds up a reaction." }]);
    expect(extractFlashcards("Sublimation is when a solid turns straight into a gas.")).toEqual([{ term: "Sublimation", definition: "When a solid turns straight into a gas." }]);
  });

  it("makes one card per term and nothing from empty notes", () => {
    expect(extractFlashcards("Mole: a unit\nmole: the same unit again")).toHaveLength(1);
    expect(extractFlashcards("")).toEqual([]);
  });
});
