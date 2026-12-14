// Keyboard shortcuts for the whole app.

import { TAB_IDS } from "./layout/tabs";

export type ShortcutAction = { kind: "tab"; index: number } | { kind: "addAssignment" } | { kind: "newNote" } | { kind: "search" } | { kind: "help" } | { kind: "close" };

export const SHORTCUT_LIST: { keys: string; does: string }[] = [
  { keys: `1 – ${TAB_IDS.length}`, does: "Switch tabs (in your tab order)" },
  { keys: "A", does: "Add an assignment" },
  { keys: "N", does: "New sticky note" },
  { keys: "/", does: "Search everything" },
  { keys: "?", does: "Show or hide this list" },
  { keys: "Esc", does: "Close this list" },
];

interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  // The element the key was pressed in.
  target: { tagName?: string; isContentEditable?: boolean } | null;
}

// Typing in a box must never trigger a shortcut.
function isTyping(target: KeyPress["target"]): boolean {
  return target !== null && (target.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName ?? ""));
}

export function shortcutFor(press: KeyPress): ShortcutAction | null {
  if (press.key === "Escape") return { kind: "close" };
  if (press.ctrlKey || press.metaKey || press.altKey || isTyping(press.target)) return null;
  if (/^[1-9]$/.test(press.key)) return { kind: "tab", index: Number(press.key) - 1 };
  switch (press.key.toLowerCase()) {
    case "a":
      return { kind: "addAssignment" };
    case "n":
      return { kind: "newNote" };
    case "/":
      return { kind: "search" };
    case "?":
      return { kind: "help" };
    default:
      return null;
  }
}
