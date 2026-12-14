import { describe, expect, it } from "vitest";
import { shortcutFor } from "./shortcuts";

const element = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable });
const press = (key: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: { tagName: string; isContentEditable: boolean } }> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target: element("BODY"),
  ...extra,
});

describe("shortcutFor", () => {
  it("maps number keys to tabs and letters to actions", () => {
    expect(shortcutFor(press("1"))).toEqual({ kind: "tab", index: 0 });
    expect(shortcutFor(press("3"))).toEqual({ kind: "tab", index: 2 });
    expect(shortcutFor(press("A"))).toEqual({ kind: "addAssignment" });
    expect(shortcutFor(press("n"))).toEqual({ kind: "newNote" });
    expect(shortcutFor(press("?"))).toEqual({ kind: "help" });
    expect(shortcutFor(press("/"))).toEqual({ kind: "search" });
    expect(shortcutFor(press("/", { target: element("INPUT") }))).toBeNull();
    expect(shortcutFor(press("x"))).toBeNull();
  });

  it("never fires while typing in a box or with Ctrl/Cmd held", () => {
    for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(shortcutFor(press("a", { target: element(tag) }))).toBeNull();
    }
    expect(shortcutFor(press("n", { target: element("DIV", true) }))).toBeNull();
    expect(shortcutFor(press("1", { ctrlKey: true }))).toBeNull();
    expect(shortcutFor(press("n", { metaKey: true }))).toBeNull();
  });

  it("lets Escape close things even from a box", () => {
    expect(shortcutFor(press("Escape", { target: element("INPUT") }))).toEqual({ kind: "close" });
  });
});
