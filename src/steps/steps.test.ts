import { describe, expect, it } from "vitest";
import type { Step } from "./steps";
import { addStep, MAX_STEPS, moveStep, nextStep, removeStep, renameStep, sanitizeStepLists, stepProblem, stepProgress, toggleStep, withSteps } from "./steps";

const three = (): Step[] => [
  { id: "a", text: "Read 5.1", done: false },
  { id: "b", text: "Problems 1–10", done: false },
  { id: "c", text: "Submit", done: false },
];

describe("steps", () => {
  it("checks off steps, counts progress, and finds the next one", () => {
    let steps = toggleStep(toggleStep(three(), "a"), "b");
    expect(stepProgress(steps)).toEqual({ done: 2, total: 3 });
    expect(nextStep(steps)?.text).toBe("Submit");
    steps = toggleStep(steps, "c");
    expect(nextStep(steps)).toBeUndefined();
    expect(toggleStep(steps, "c").find((s) => s.id === "c")?.done).toBe(false);
  });

  it("adds, renames, reorders, and deletes", () => {
    let steps = addStep(three(), "  Check answers ", "d");
    expect(steps.map((s) => s.text)).toEqual(["Read 5.1", "Problems 1–10", "Submit", "Check answers"]);
    steps = moveStep(steps, "d", 2);
    expect(steps.map((s) => s.id)).toEqual(["a", "b", "d", "c"]);
    steps = renameStep(steps, "a", "Read 5.1 and 5.2");
    expect(steps[0].text).toBe("Read 5.1 and 5.2");
    expect(removeStep(steps, "b").map((s) => s.id)).toEqual(["a", "d", "c"]);
  });

  it("rejects empty, too long, duplicate, and too many steps", () => {
    expect(stepProblem(three(), "   ")).toBe("Type a step first.");
    expect(stepProblem(three(), "x".repeat(101))).toContain("100 characters");
    expect(stepProblem(three(), "submit")).toBe("That step is already on the list.");
    // Renaming a step to its own name is fine.
    expect(stepProblem(three(), "Submit", "c")).toBeNull();
    const full = Array.from({ length: MAX_STEPS }, (_, i) => ({ id: String(i), text: `Step ${i}`, done: false }));
    expect(stepProblem(full, "One more")).toContain("up to 20");
  });

  it("keeps each assignment's list separate and drops empty ones", () => {
    const lists = withSteps(withSteps({}, "manual:x@2026-10-23", three()), "manual:x@2026-10-30", [three()[0]]);
    expect(Object.keys(lists)).toEqual(["manual:x@2026-10-23", "manual:x@2026-10-30"]);
    expect(withSteps(lists, "manual:x@2026-10-30", [])).toEqual({ "manual:x@2026-10-23": three() });
  });

  it("drops broken saved steps", () => {
    expect(sanitizeStepLists({ a: [three()[0], { id: "x" }, { id: "y", text: " ", done: false }], b: "nope", c: [] })).toEqual({ a: [three()[0]] });
    expect(sanitizeStepLists([1])).toEqual({});
  });
});
