// Grades (2026-11-13): what Canvas says goes in, your corrections stay, and the grade is worked out
// from the syllabus categories when Canvas doesn't show one.

import { describe, expect, it } from "vitest";
import type { FetchedClass } from "./grades";
import { editCategory, letterFor, mergeFetched, newCategory, newClass, parseScore, removeCategory, sanitizeGrades, shownGrade, undoEdits, weightTotal, workedOutGrade } from "./grades";

const chem: FetchedClass = {
  canvasId: "101",
  code: "chem_102_120268_260836",
  name: "General Chemistry I",
  overall: null,
  letter: null,
  groups: [
    { id: "1", name: "Exams", weight: 60, earned: 85, possible: 100, graded: 1 },
    { id: "2", name: "Homework", weight: 30, earned: 190, possible: 200, graded: 4 },
    { id: "3", name: "Final", weight: 10, earned: 0, possible: 0, graded: 0 },
  ],
};

describe("putting Canvas's grades in", () => {
  it("names the class like the Assignments tab and works out the grade from weighted categories when Canvas shows none", () => {
    const [gradeClass] = mergeFetched([], [chem]);
    expect(gradeClass.name).toBe("CHEM 102");
    expect(gradeClass.categories.map((c) => [c.name, c.weight, c.score])).toEqual([
      ["Exams", 60, 85],
      ["Homework", 30, 95],
      ["Final", 10, null],
    ]);
    // Only graded categories count, like Canvas's current grade: (60×85 + 30×95) / 90.
    expect(workedOutGrade(gradeClass)).toBe(88.33);
    expect(shownGrade(gradeClass)).toEqual({ percent: 88.33, letter: "B+", from: "categories" });
    expect(weightTotal(gradeClass)).toBe(100);
  });

  it("shows Canvas's own overall grade and letter when it has one", () => {
    const [gradeClass] = mergeFetched([], [{ ...chem, overall: 91.2, letter: "A-" }]);
    expect(shownGrade(gradeClass)).toEqual({ percent: 91.2, letter: "A-", from: "canvas" });
  });

  it("keeps your corrections, your categories, and deleted categories through the next check", () => {
    let [gradeClass] = mergeFetched([], [{ ...chem, overall: 90, letter: "A-" }]);
    gradeClass = editCategory(gradeClass, "canvas-1", { weight: 50 });
    gradeClass = removeCategory(gradeClass, "canvas-3");
    gradeClass = { ...gradeClass, categories: [...gradeClass.categories, { ...newCategory("mine", "Participation"), weight: 20, score: 100 }] };

    const newer = { ...chem, overall: 92, letter: "A-", groups: chem.groups.map((g) => (g.id === "1" ? { ...g, weight: 65, earned: 90 } : g)) };
    const [after] = mergeFetched([gradeClass], [newer]);
    const exams = after.categories.find((c) => c.id === "canvas-1")!;
    expect(exams.weight).toBe(50);
    expect(exams.score).toBe(90);
    expect(after.categories.map((c) => c.name)).toEqual(["Exams", "Homework", "Participation"]);
    // With changes, the grade is worked out from the categories, not taken from Canvas.
    expect(shownGrade(after)?.from).toBe("categories");
    expect(after.overall).toBe(92);
  });

  it("puts Canvas's numbers back with Use Canvas's", () => {
    let [gradeClass] = mergeFetched([], [chem]);
    gradeClass = editCategory(gradeClass, "canvas-2", { score: 50, name: "HW" });
    expect(gradeClass.categories[1]).toMatchObject({ name: "HW", score: 50, edited: ["score", "name"] });
    gradeClass = undoEdits(gradeClass, "canvas-2");
    expect(gradeClass.categories[1]).toMatchObject({ name: "Homework", score: 95, edited: [] });
  });

  it("keeps a class you hid hidden, and a class not on Canvas anymore", () => {
    const [gradeClass] = mergeFetched([], [chem]);
    const old = newClass("old", "Last semester");
    const after = mergeFetched([{ ...gradeClass, hidden: true }, old], [chem]);
    expect(after.map((c) => [c.name, c.hidden])).toEqual([
      ["CHEM 102", true],
      ["Last semester", false],
    ]);
  });
});

describe("working out a grade", () => {
  it("uses points for a class without weights, and the plain average for categories typed in without points", () => {
    const [unweighted] = mergeFetched([], [{ ...chem, groups: chem.groups.map((g) => ({ ...g, weight: null })) }]);
    // (85 + 190) / (100 + 200)
    expect(workedOutGrade(unweighted)).toBe(91.67);
    const typed = { ...newClass("x", "CS 124"), categories: [{ ...newCategory("a", "MPs"), score: 100 }, { ...newCategory("b", "Quizzes"), score: 80 }] };
    expect(workedOutGrade(typed)).toBe(90);
    expect(shownGrade(newClass("y", "Empty"))).toBeNull();
  });

  it("gives letters on the usual scale", () => {
    expect([93, 92.99, 90, 87, 83, 80, 59.9].map(letterFor)).toEqual(["A", "A-", "A-", "B+", "B", "B-", "F"]);
  });

  it("says when the weights don't add up to 100", () => {
    const gradeClass = { ...newClass("x", "MATH 231"), categories: [{ ...newCategory("a", "Exams"), weight: 60 }, { ...newCategory("b", "Homework"), weight: 25 }] };
    expect(weightTotal(gradeClass)).toBe(85);
  });
});

describe("saved grades", () => {
  it("drops damaged entries and numbers out of range", () => {
    const saved = sanitizeGrades([{ id: "a", name: "CS 124", categories: [{ id: "c", name: "MPs", weight: 500, score: 98 }, { name: "no id" }] }, { id: "a" }, "junk", null]);
    expect(saved).toHaveLength(1);
    expect(saved[0].categories).toEqual([{ id: "c", name: "MPs", weight: null, score: 98, fraction: null, points: null, fromCanvas: false, canvas: null, edited: [] }]);
  });
});

// Fractions in the score box (2026-11-14, Ryan's request).
describe("a score typed as a fraction", () => {
  it("becomes a percent, and plain numbers still work", () => {
    expect(parseScore("45/50")).toEqual({ kind: "ok", score: 90, fraction: "45/50" });
    expect(parseScore(" 17.5 / 20 ")).toEqual({ kind: "ok", score: 87.5, fraction: "17.5/20" });
    expect(parseScore("1/3")).toEqual({ kind: "ok", score: 33.33, fraction: "1/3" });
    expect(parseScore("92.5")).toEqual({ kind: "ok", score: 92.5, fraction: null });
    expect(parseScore("")).toEqual({ kind: "ok", score: null, fraction: null });
  });

  it("isn't used when it's unfinished, divides by 0, isn't a number, or is out of range", () => {
    expect(parseScore("45/")).toEqual({ kind: "typing" });
    expect(parseScore("45/0")).toEqual({ kind: "bad", why: "form" });
    expect(parseScore("/50")).toEqual({ kind: "bad", why: "form" });
    expect(parseScore("1/2/3")).toEqual({ kind: "bad", why: "form" });
    expect(parseScore("-5")).toEqual({ kind: "bad", why: "form" });
    expect(parseScore("1e2")).toEqual({ kind: "bad", why: "form" });
    expect(parseScore("90/50")).toEqual({ kind: "bad", why: "range" });
    expect(parseScore("900")).toEqual({ kind: "bad", why: "range" });
  });

  it("stays when Canvas is checked again, goes away with Use Canvas's, and a saved fraction that doesn't match its score is dropped", () => {
    const [first] = mergeFetched([], [chem]);
    const edited = editCategory(first, "canvas-1", { score: 90, fraction: "45/50" });
    const [again] = mergeFetched([edited], [chem]);
    expect(again.categories[0]).toMatchObject({ score: 90, fraction: "45/50", edited: ["score"] });
    expect(undoEdits(again, "canvas-1").categories[0]).toMatchObject({ score: 85, fraction: null });
    expect(sanitizeGrades(JSON.parse(JSON.stringify([again])))[0].categories[0].fraction).toBe("45/50");
    const wrong = [{ ...again, categories: [{ ...again.categories[0], fraction: "1/2" }] }];
    expect(sanitizeGrades(JSON.parse(JSON.stringify(wrong)))[0].categories[0].fraction).toBeNull();
  });
});
