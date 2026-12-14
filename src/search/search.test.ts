import { describe, expect, it } from "vitest";
import type { SearchItem } from "./search";
import { highlightParts, matches, matchingLine, normalize, queryWords, search, tabOfResult } from "./search";

const item = (kind: SearchItem["kind"], id: string, text: string): SearchItem => ({ kind, id, title: text, detail: "", text });

describe("search", () => {
  const items = [
    item("assignment", "a1", "Lab report 5 CHEM 203"),
    item("assignment", "a2", "Worksheet 15 MATH 231"),
    item("flashcard", "f1", "molarity moles of solute per liter CHEM 202 notes"),
    item("note", "n1", "Units Molarity: moles per liter CHEM 202"),
    item("feature", "g1", "Résumé builder"),
  ];

  it("matches every word in any order, ignoring capitals", () => {
    expect(search(items, "chem lab").map((g) => g.results.map((r) => r.id))).toEqual([["a1"]]);
    expect(search(items, "MOLARITY").map((g) => [g.kind, g.results.map((r) => r.id)])).toEqual([
      ["note", ["n1"]],
      ["flashcard", ["f1"]],
    ]);
  });

  it("ignores accents both ways and finds nothing for nonsense", () => {
    expect(search(items, "resume")[0].results[0].id).toBe("g1");
    expect(matches(items[0], queryWords("labé"))).toBe(false);
    expect(normalize("Résumé")).toBe("resume");
    expect(search(items, "zzzz")).toEqual([]);
    expect(search(items, "   ")).toEqual([]);
  });

  it("keeps groups in a fixed order and every match (the view shows 5 at first)", () => {
    const many = Array.from({ length: 8 }, (_, i) => item("daily", `d${i}`, `Review ${i}`));
    expect(search(many, "review")[0].results).toHaveLength(8);
  });
});

describe("highlightParts", () => {
  it("marks the matching words, keeping the original letters", () => {
    expect(highlightParts("Molarity: moles per liter", ["mol"])).toEqual([
      { text: "Mol", match: true },
      { text: "arity: ", match: false },
      { text: "mol", match: true },
      { text: "es per liter", match: false },
    ]);
    expect(highlightParts("Résumé tips", ["resume"])).toEqual([
      { text: "Résumé", match: true },
      { text: " tips", match: false },
    ]);
    expect(highlightParts("Nothing here", [])).toEqual([{ text: "Nothing here", match: false }]);
  });
});

describe("matchingLine", () => {
  it("picks the note line with a searched word", () => {
    expect(matchingLine("Gas laws\nBoyle: PV constant\nMolarity: moles per liter", ["molarity"])).toBe("Molarity: moles per liter");
    expect(matchingLine("Gas laws\nBoyle", ["xyz"])).toBe("Gas laws");
  });
});

describe("tabOfResult", () => {
  it("knows which tab each result opens, so results on hidden tabs can be left out", () => {
    const featureTab = (id: string) => (id === "focus-stats" ? "focus" : undefined);
    expect(tabOfResult(item("note", "n", "x"), featureTab)).toBe("study");
    expect(tabOfResult(item("flashcard", "f", "x"), featureTab)).toBe("study");
    expect(tabOfResult(item("class", "c", "x"), featureTab)).toBe("assignments");
    expect(tabOfResult(item("feature", "focus-stats", "x"), featureTab)).toBe("focus");
    expect(tabOfResult(item("feature", "backup", "x"), featureTab)).toBeUndefined();
  });
});
