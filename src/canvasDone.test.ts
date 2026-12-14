import { describe, expect, it } from "vitest";
import { autoMark } from "./canvasDone";

describe("autoMark", () => {
  const listed = new Set(["event-assignment-1", "event-assignment-2", "event-assignment-3"]);

  it("checks off submitted assignments that are in your list", () => {
    const result = autoMark(new Set(["event-assignment-3"]), new Set(), ["event-assignment-1", "event-assignment-3", "event-assignment-99"], listed);
    expect(result.newlyMarked).toEqual(["event-assignment-1"]);
    expect([...result.doneIds].sort()).toEqual(["event-assignment-1", "event-assignment-3"]);
  });

  it("never re-checks one you unchecked on purpose", () => {
    const first = autoMark(new Set(), new Set(), ["event-assignment-1"], listed);
    const unchecked = new Set([...first.doneIds].filter((id) => id !== "event-assignment-1"));
    const second = autoMark(unchecked, first.autoMarked, ["event-assignment-1"], listed);
    expect(second.newlyMarked).toEqual([]);
    expect(second.doneIds.has("event-assignment-1")).toBe(false);
  });
});
