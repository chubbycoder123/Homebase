// Changes from the other device are shown by reloading every screen's saved data, which would lose
// whatever is going on right now. They wait while any of these is true.

import { useEffect } from "react";

const holds = new Set<string>();

// For screens with something running that lives only in memory (a focus timer, a flashcard session).
export function useSyncHold(reason: string, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    holds.add(reason);
    return () => {
      holds.delete(reason);
    };
  }, [reason, active]);
}

function typing(): boolean {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  return element instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "reset", "range", "color"].includes(element.type);
}

// Panels (☰ More), Search, and Trash would close.
const OPEN_PANELS = '.theme-editor, [role="dialog"], .trash-panel';

export function canApplyNow(): boolean {
  return holds.size === 0 && !typing() && document.querySelector(OPEN_PANELS) === null;
}
