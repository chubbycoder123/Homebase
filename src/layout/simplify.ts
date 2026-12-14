// ☰ More → 🧹 Simplify: sections and features that can be hidden when they aren't used. Hiding
// only takes them off the screen; everything saved in them stays, and turning them back on shows
// them again. Whole tabs are hidden in ⚙️ Layout (Simplify shows those switches too).

import { createContext, useContext } from "react";
import type { TabId } from "./tabs";

export type SimplifyArea = TabId | "header";

export interface SimplifyItem {
  // Section ids are "tab:section" (as in ⚙️ Layout); smaller features use their own name.
  id: string;
  area: SimplifyArea;
  label: string;
  // The 📖 Guide features it hides, so the Guide and Search can say they're hidden.
  features: string[];
}

export const SIMPLIFY_ITEMS: SimplifyItem[] = [
  { id: "today-summary", area: "assignments", label: "Today summary (the line of what's due)", features: ["today-summary"] },
  { id: "weather-card", area: "assignments", label: "Weather line", features: ["weather-card"] },
  { id: "assignments:today", area: "assignments", label: "Daily tasks", features: ["daily-list"] },
  { id: "assignments:events", area: "assignments", label: "Big events and study plans", features: ["big-events", "study-plan"] },
  { id: "assignments:schedule", area: "assignments", label: "Class schedule", features: ["class-schedule"] },
  { id: "add-assignment", area: "assignments", label: "+ Add assignment", features: ["add-assignment"] },
  { id: "show-by", area: "assignments", label: "Show by class or week", features: ["show-by"] },
  { id: "estimates", area: "assignments", label: "⏱ Time estimates and busy days", features: ["estimates"] },
  { id: "steps", area: "assignments", label: "☑ Steps", features: ["steps"] },
  { id: "snooze", area: "assignments", label: "💤 Snooze assignments", features: ["snooze"] },
  { id: "email:pinned", area: "email", label: "📌 Pinned emails", features: ["email-pin"] },
  { id: "email:search", area: "email", label: "Email search", features: ["email-search"] },
  { id: "email:useful", area: "email", label: "Useful info emails", features: [] },
  { id: "email-snooze", area: "email", label: "💤 Snooze emails", features: ["email-snooze"] },
  { id: "email-to-assignment", area: "email", label: "+ Add as assignment", features: ["email-to-assignment"] },
  { id: "focus:task", area: "focus", label: "What are you working on?", features: [] },
  { id: "focus:stats", area: "focus", label: "Focus stats", features: ["focus-stats"] },
  { id: "focus:blocked", area: "focus", label: "Blocked sites", features: ["site-blocking"] },
  { id: "focus:settings", area: "focus", label: "Timer settings", features: [] },
  { id: "study:maker", area: "study", label: "Make flashcards", features: ["flashcard-maker"] },
  { id: "study-notes", area: "study", label: "Sticky notes", features: ["sticky-notes"] },
  { id: "weather:hours", area: "weather", label: "Next 12 hours", features: [] },
  { id: "weather:days", area: "weather", label: "Next 7 days", features: [] },
  { id: "search", area: "header", label: "🔍 Search button (/ still opens it)", features: ["search"] },
  { id: "shortcut-tip", area: "header", label: "Keyboard tip at the bottom of the page", features: [] },
  { id: "more:reminders", area: "header", label: "🔔 Reminders in ☰ More", features: ["reminders", "cloud-reminders"] },
  { id: "more:sites", area: "header", label: "🌐 Sites in ☰ More", features: ["sites", "teach-website"] },
  { id: "more:backup", area: "header", label: "💾 Backup in ☰ More", features: ["backup", "trash"] },
  { id: "more:health", area: "header", label: "🩺 Health in ☰ More", features: ["health", "check-times", "health-for-claude", "cloud-check", "self-check", "automated-tests"] },
  { id: "more:guest", area: "header", label: "👤 Guest mode in ☰ More", features: ["guest-mode"] },
];

const KNOWN_IDS = new Set(SIMPLIFY_ITEMS.map((item) => item.id));

// Keeps only ids the app knows, each once.
export function sanitizeSimplify(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && KNOWN_IDS.has(id)))] : [];
}

// Essentials keeps assignments, the daily to-do list, email, and the timer.
export const ESSENTIALS = {
  hidden: ["weather-card", "assignments:events", "assignments:schedule", "show-by", "estimates", "steps", "snooze", "email:pinned", "email-snooze", "email-to-assignment", "focus:stats", "focus:blocked", "shortcut-tip"],
  hiddenTabs: ["study", "grades", "weather"] as TabId[],
};

// The Simplify item that hides a 📖 Guide feature, if it's hidden.
export function hidingItem(featureId: string, hidden: readonly string[]): SimplifyItem | undefined {
  return SIMPLIFY_ITEMS.find((item) => hidden.includes(item.id) && item.features.includes(featureId));
}

// What's hidden, for any part of the app to check with useShown().
export const SimplifyContext = createContext<readonly string[]>([]);

export function useShown(): (id: string) => boolean {
  const hidden = useContext(SimplifyContext);
  return (id) => !hidden.includes(id);
}
