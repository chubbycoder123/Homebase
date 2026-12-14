import { useMemo } from "react";
import { useMinute } from "./clock";
import type { AssignmentGroups } from "./assignments";
import type { BigEvent } from "./events/bigEvents";
import { openFoldsAround } from "./layout/Fold";
import type { SummaryTarget } from "./summary/today";
import { todaySummary } from "./summary/today";

interface TodaySummaryProps {
  loading: boolean;
  todo: AssignmentGroups;
  events: BigEvent[];
  newImportantEmails: number | null;
  onOpenEmail: () => void;
}

// Where each part scrolls to; the second id is used when the first section isn't showing
// (for example when assignments are grouped by class).
const SCROLL_TARGETS: Record<Exclude<SummaryTarget, "email">, string[]> = {
  overdue: ["assignments-overdue", "assignments-title"],
  soon: ["assignments-soon", "assignments-title"],
  events: ["big-events"],
};

export default function TodaySummary({ loading, todo, events, newImportantEmails, onOpenEmail }: TodaySummaryProps) {
  const now = useMinute();
  const parts = useMemo(() => todaySummary(todo, events, newImportantEmails, now), [todo, events, newImportantEmails, now]);

  function go(target: SummaryTarget) {
    if (target === "email") {
      onOpenEmail();
      return;
    }
    const section = SCROLL_TARGETS[target].map((id) => document.getElementById(id)).find((element) => element !== null);
    if (!section) return;
    openFoldsAround(section);
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (loading) {
    return (
      <p className="today-summary help" role="status">
        Checking what's due…
      </p>
    );
  }

  return (
    <nav className="today-summary" aria-label="Today at a glance">
      {parts.map((part, index) => (
        <span key={part.text} className="today-summary-item">
          {index > 0 && (
            <span className="today-summary-dot" aria-hidden="true">
              ·
            </span>
          )}
          {part.target ? (
            <button type="button" className={`today-summary-part ${part.tone}`} onClick={() => go(part.target!)}>
              {part.text}
            </button>
          ) : (
            <span className={`today-summary-part ${part.tone}`}>{part.text}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
