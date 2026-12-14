import { describe, expect, it } from "vitest";
import type { TrashItem } from "./trash";
import { addToTrash, firstLine, insertAt, pruneTrash, removeFromTrash, sanitizeTrash } from "./trash";

const now = new Date(2026, 9, 20, 12);
const item = (id: string, kind: TrashItem["kind"] = "note", deletedAt = now.getTime()): TrashItem => ({ kind, id, label: id, course: "CHEM 202", index: 0, deletedAt, data: { id } });

describe("trash", () => {
  it("lists newest first and replaces an item deleted twice", () => {
    let trash = addToTrash([], item("a"));
    trash = addToTrash(trash, item("b"));
    trash = addToTrash(trash, { ...item("a"), label: "again" });
    expect(trash.map((t) => t.label)).toEqual(["again", "b"]);
    // A note and a deck can share an id without clashing.
    expect(addToTrash(trash, item("a", "deck"))).toHaveLength(3);
    expect(removeFromTrash(trash, "note", "a").map((t) => t.id)).toEqual(["b"]);
  });

  it("forgets items after 30 days", () => {
    const old = item("old", "note", now.getTime() - 31 * 86_400_000);
    const recent = item("recent", "note", now.getTime() - 29 * 86_400_000);
    expect(pruneTrash([old, recent], now).map((t) => t.id)).toEqual(["recent"]);
  });

  it("puts a restored item back in its old spot", () => {
    const list = [{ id: "x" }, { id: "y" }, { id: "z" }];
    expect(insertAt(list, { id: "r" }, 1).map((t) => t.id)).toEqual(["x", "r", "y", "z"]);
    expect(insertAt(list, { id: "r" }, 99).map((t) => t.id)).toEqual(["x", "y", "z", "r"]);
    expect(insertAt(list, { id: "y" }, 0).map((t) => t.id)).toEqual(["y", "x", "z"]);
  });

  it("labels a note by its first line and drops broken saved items", () => {
    expect(firstLine("\n  Molarity: moles per liter\nmore")).toBe("Molarity: moles per liter");
    expect(firstLine("x".repeat(80))).toHaveLength(60);
    expect(sanitizeTrash([item("a"), { kind: "car", id: "b" }, { ...item("c"), data: null }])).toEqual([item("a")]);
  });
});
