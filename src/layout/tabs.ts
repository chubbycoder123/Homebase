// How the app's tabs are set up: their order, which are hidden, their names and icons, where
// the tab bar sits (top, left side, or bottom), and which tab opens at start-up.

import type { ThemeTab } from "../theme/theme";
import { THEME_TABS } from "../theme/theme";

export type TabId = ThemeTab;
export const TAB_IDS: readonly TabId[] = THEME_TABS;

export const DEFAULT_TAB_NAMES: Record<TabId, string> = { assignments: "Assignments", email: "Email", focus: "Focus", study: "Study", grades: "Grades", weather: "Weather" };
export const TAB_ICONS: Record<TabId, string> = { assignments: "📋", email: "✉️", focus: "⏱️", study: "📚", grades: "🎓", weather: "🌤️" };
export const MAX_TAB_NAME_LENGTH = 20;

export const PLACEMENTS = [
  { id: "top", label: "Top" },
  { id: "left", label: "Left side" },
  { id: "right", label: "Right side" },
  { id: "bottom", label: "Bottom" },
] as const;
export type Placement = (typeof PLACEMENTS)[number]["id"];

// Side bars move to the top on narrow screens like phones, so the page keeps its room.
export function placementOn(placement: Placement, narrow: boolean): Placement {
  return narrow && (placement === "left" || placement === "right") ? "top" : placement;
}

export const LABEL_STYLES = [
  { id: "text", label: "Names only" },
  { id: "icon-text", label: "Icons and names" },
  { id: "icon", label: "Icons only" },
] as const;
export type LabelStyle = (typeof LABEL_STYLES)[number]["id"];

// How tightly lists are spaced. Compact fits more on the screen; it changes spacing only.
export const DENSITIES = [
  { id: "comfortable", label: "Comfortable" },
  { id: "compact", label: "Compact" },
] as const;
export type Density = (typeof DENSITIES)[number]["id"];

// The parts of each tab that can be reordered, top to bottom by default.
export const TAB_SECTIONS = {
  assignments: [
    { id: "today", label: "Today (daily tasks)" },
    { id: "events", label: "Big events" },
    { id: "assignments", label: "Assignments" },
    { id: "schedule", label: "Class schedule" },
  ],
  email: [
    { id: "pinned", label: "Pinned" },
    { id: "search", label: "Search" },
    { id: "mandatory", label: "Mandatory" },
    { id: "useful", label: "Useful info" },
  ],
  focus: [
    { id: "task", label: "What are you working on?" },
    { id: "timer", label: "Timer" },
    { id: "stats", label: "Your focus stats" },
    { id: "blocked", label: "Blocked sites" },
    { id: "settings", label: "Timer settings" },
  ],
  study: [
    { id: "maker", label: "Make flashcards" },
    { id: "decks", label: "Your decks" },
  ],
  grades: [
    { id: "classes", label: "Your classes" },
    { id: "add", label: "Add a class" },
  ],
  weather: [
    { id: "now", label: "Right now" },
    { id: "hours", label: "Next 12 hours" },
    { id: "days", label: "Next 7 days" },
    { id: "settings", label: "Weather settings" },
  ],
} as const satisfies Record<TabId, readonly { id: string; label: string }[]>;

export type SectionId<T extends TabId> = (typeof TAB_SECTIONS)[T][number]["id"];
export type SectionOrder = { [T in TabId]: SectionId<T>[] };

export const DEFAULT_SECTIONS: SectionOrder = {
  assignments: TAB_SECTIONS.assignments.map((s) => s.id),
  email: TAB_SECTIONS.email.map((s) => s.id),
  focus: TAB_SECTIONS.focus.map((s) => s.id),
  study: TAB_SECTIONS.study.map((s) => s.id),
  grades: TAB_SECTIONS.grades.map((s) => s.id),
  weather: TAB_SECTIONS.weather.map((s) => s.id),
};

export interface TabLayout {
  // The order of the sections inside each tab.
  sections: SectionOrder;
  order: TabId[];
  hidden: TabId[];
  names: Partial<Record<TabId, string>>;
  placement: Placement;
  labelStyle: LabelStyle;
  // 2 once a saved "Names only" from before icons were the default has been switched to "Icons and
  // names" (done once, so choosing "Names only" again afterward sticks).
  labelsVersion: number;
  density: Density;
  // A specific tab, or "last" to reopen whichever tab was open last time.
  startTab: TabId | "last";
  lastTab: TabId;
}

export const DEFAULT_LAYOUT: TabLayout = {
  sections: DEFAULT_SECTIONS,
  order: [...TAB_IDS],
  hidden: [],
  names: {},
  placement: "top",
  labelStyle: "icon-text",
  labelsVersion: 2,
  density: "comfortable",
  startTab: "assignments",
  lastTab: "assignments",
};

function isTabId(value: unknown): value is TabId {
  return TAB_IDS.includes(value as TabId);
}

export function tabName(layout: TabLayout, id: TabId): string {
  return layout.names[id] || DEFAULT_TAB_NAMES[id];
}

export function visibleTabs(layout: TabLayout): TabId[] {
  return layout.order.filter((id) => !layout.hidden.includes(id));
}

// The tab to show when the app opens, never a hidden one.
export function startingTab(layout: TabLayout): TabId {
  const wanted = layout.startTab === "last" ? layout.lastTab : layout.startTab;
  const visible = visibleTabs(layout);
  return visible.includes(wanted) ? wanted : visible[0];
}

// Moves a tab to a new position in the order (used by both dragging and the arrow buttons).
export function moveTab(layout: TabLayout, id: TabId, toIndex: number): TabLayout {
  const order = layout.order.filter((other) => other !== id);
  order.splice(Math.max(0, Math.min(order.length, toIndex)), 0, id);
  return { ...layout, order };
}

// Moves a section to a new position inside its tab.
export function moveSection<T extends TabId>(layout: TabLayout, tab: T, section: SectionId<T>, toIndex: number): TabLayout {
  const order = (layout.sections[tab] as SectionId<T>[]).filter((other) => other !== section);
  order.splice(Math.max(0, Math.min(order.length, toIndex)), 0, section);
  return { ...layout, sections: { ...layout.sections, [tab]: order } };
}

// Keeps a saved section order valid: known sections only, each once. A section the saved order
// doesn't have yet (one added to the app later) goes where it is in the default order: right after
// the section that comes before it there.
function sanitizeSections(raw: unknown): SectionOrder {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const fix = <T extends TabId>(tab: T): SectionId<T>[] => {
    const known = DEFAULT_SECTIONS[tab] as SectionId<T>[];
    const saved = Array.isArray(source[tab]) ? (source[tab] as unknown[]).filter((id): id is SectionId<T> => known.includes(id as SectionId<T>)) : [];
    const order = [...new Set(saved)];
    known.forEach((id, index) => {
      if (order.includes(id)) return;
      const before = known.slice(0, index).reverse().find((other) => order.includes(other));
      order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
    });
    return order;
  };
  return { assignments: fix("assignments"), email: fix("email"), focus: fix("focus"), study: fix("study"), grades: fix("grades"), weather: fix("weather") };
}

// Hides or shows a tab. The last visible tab can't be hidden.
export function setHidden(layout: TabLayout, id: TabId, hidden: boolean): TabLayout {
  if (hidden && visibleTabs(layout).filter((other) => other !== id).length === 0) {
    return layout;
  }
  return { ...layout, hidden: hidden ? [...new Set([...layout.hidden, id])] : layout.hidden.filter((other) => other !== id) };
}

export function renameTab(layout: TabLayout, id: TabId, name: string): TabLayout {
  const names = { ...layout.names };
  const trimmed = name.trim().slice(0, MAX_TAB_NAME_LENGTH);
  if (trimmed && trimmed !== DEFAULT_TAB_NAMES[id]) {
    names[id] = trimmed;
  } else {
    delete names[id];
  }
  return { ...layout, names };
}

// Repairs a saved layout: every tab appears exactly once, at least one is visible, and every
// choice is one the app knows about.
export function sanitizeLayout(raw: unknown): TabLayout {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const savedOrder = Array.isArray(source.order) ? source.order.filter(isTabId) : [];
  const order = [...new Set([...savedOrder, ...TAB_IDS])];
  let hidden = Array.isArray(source.hidden) ? [...new Set(source.hidden.filter(isTabId))] : [];
  if (hidden.length >= TAB_IDS.length) hidden = [];
  const names: Partial<Record<TabId, string>> = {};
  if (typeof source.names === "object" && source.names !== null) {
    for (const [id, name] of Object.entries(source.names as Record<string, unknown>)) {
      if (isTabId(id) && typeof name === "string" && name.trim()) names[id] = name.trim().slice(0, MAX_TAB_NAME_LENGTH);
    }
  }
  const placement = PLACEMENTS.some((p) => p.id === source.placement) ? (source.placement as Placement) : DEFAULT_LAYOUT.placement;
  const savedStyle = LABEL_STYLES.some((s) => s.id === source.labelStyle) ? (source.labelStyle as LabelStyle) : DEFAULT_LAYOUT.labelStyle;
  // Layouts saved before icons were the default had "Names only" without anyone choosing it.
  const labelStyle = source.labelsVersion !== 2 && savedStyle === "text" ? "icon-text" : savedStyle;
  const density = DENSITIES.some((d) => d.id === source.density) ? (source.density as Density) : DEFAULT_LAYOUT.density;
  const startTab = source.startTab === "last" || isTabId(source.startTab) ? source.startTab : DEFAULT_LAYOUT.startTab;
  const lastTab = isTabId(source.lastTab) ? source.lastTab : DEFAULT_LAYOUT.lastTab;
  return { sections: sanitizeSections(source.sections), order, hidden, names, placement, labelStyle, labelsVersion: 2, density, startTab, lastTab };
}
