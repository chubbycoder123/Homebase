import type { ReactNode } from "react";
import { useState } from "react";
import { useMinute } from "../clock";
import { loadOpenSections, saveOpenSection } from "../storage";

// Opens every folded section around an element, so jumping to it (Search, the Guide, the Today
// summary) shows it.
export function openFoldsAround(element: HTMLElement): void {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
}

interface FoldProps {
  // Where the open or folded choice is remembered, like "focus:blocked".
  id: string;
  title: string;
  // The one line shown while folded, like "2 coming up". It is given the time when it depends on it
  // ("2 of 3 left today"), so it stays right after midnight.
  summary: string | ((now: Date) => string);
  // Open until the user folds it, for sections a new user needs right away.
  defaultOpen?: boolean;
  children: ReactNode;
}

// A section that starts folded to one line, so each tab opens on its main job. The contents stay
// on the page while folded, so other parts of the app can still read from them.
export default function Fold({ id, title, summary, defaultOpen = false, children }: FoldProps) {
  const [open, setOpen] = useState(() => loadOpenSections()[id] ?? defaultOpen);
  const now = useMinute();
  return (
    <details
      className="fold"
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (next === open) return;
        setOpen(next);
        saveOpenSection(id, next);
      }}
    >
      <summary className="fold-summary">
        {open ? (
          <span className="fold-hide">Hide {title.toLowerCase()}</span>
        ) : (
          <>
            <span className="fold-title">{title}</span>
            <span className="fold-note">{typeof summary === "function" ? summary(now) : summary}</span>
          </>
        )}
      </summary>
      {children}
    </details>
  );
}
