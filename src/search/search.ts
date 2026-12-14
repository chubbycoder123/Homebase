// Searching everything in the app at once: assignments, big events, daily tasks, sticky notes,
// flashcards, class times, and the Guide's features.

export type SearchKind = "assignment" | "event" | "daily" | "note" | "flashcard" | "class" | "feature";

export const SEARCH_GROUPS: { kind: SearchKind; label: string }[] = [
  { kind: "assignment", label: "Assignments" },
  { kind: "event", label: "Big events" },
  { kind: "daily", label: "Daily tasks" },
  { kind: "note", label: "Sticky notes" },
  { kind: "flashcard", label: "Flashcards" },
  { kind: "class", label: "Class times" },
  { kind: "feature", label: "Features" },
];

export const RESULTS_PER_GROUP = 5;

// The tab a result opens; features open a panel (no tab) or the tab their Guide entry names.
export function tabOfResult(item: SearchItem, featureTab: (id: string) => string | undefined): string | undefined {
  switch (item.kind) {
    case "note":
    case "flashcard":
      return "study";
    case "feature":
      return featureTab(item.id);
    default:
      return "assignments";
  }
}

export interface SearchItem {
  kind: SearchKind;
  // Unique within its kind; also how the item is found on the page.
  id: string;
  title: string;
  // What it is and where it lives: "Sticky note · CHEM 202 · Oct 15".
  detail: string;
  // An extra line, like the part of a note that matched.
  snippet?: string;
  // Everything the item can be found by.
  text: string;
}

// Lowercase, without accents, so "Résumé" matches "resume".
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function queryWords(query: string): string[] {
  return [...new Set(normalize(query).split(/\s+/).filter(Boolean))];
}

// Every word must appear somewhere, in any order.
export function matches(item: SearchItem, words: string[]): boolean {
  const text = normalize(item.text);
  return words.length > 0 && words.every((word) => text.includes(word));
}

// Results for each group that has any, keeping every match (the view shows 5 until "Show all").
export function search(items: SearchItem[], query: string): { kind: SearchKind; label: string; results: SearchItem[] }[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  return SEARCH_GROUPS.map(({ kind, label }) => ({ kind, label, results: items.filter((item) => item.kind === kind && matches(item, words)) })).filter(
    (group) => group.results.length > 0,
  );
}

// Splits text into pieces, marking the ones that match a searched word, for highlighting.
export function highlightParts(text: string, words: string[]): { text: string; match: boolean }[] {
  if (words.length === 0 || !text) return [{ text, match: false }];
  const plain = normalize(text);
  // normalize() only drops the accent marks that NFD splits off, so walking the decomposed text and
  // skipping those marks lines up with positions in the normalized text.
  const decomposed = text.normalize("NFD");
  const marks = new Array<boolean>(plain.length).fill(false);
  for (const word of words) {
    for (let at = plain.indexOf(word); at !== -1; at = plain.indexOf(word, at + 1)) {
      for (let i = at; i < at + word.length; i++) marks[i] = true;
    }
  }
  // Walk the decomposed text, skipping accent marks (which aren't in `plain`).
  const parts: { text: string; match: boolean }[] = [];
  let index = 0;
  for (const char of decomposed) {
    const isAccent = /[̀-ͯ]/.test(char);
    const match = isAccent ? (parts[parts.length - 1]?.match ?? false) : marks[index++] ?? false;
    const last = parts[parts.length - 1];
    if (last && last.match === match) last.text += char;
    else parts.push({ text: char, match });
  }
  return parts.map((part) => ({ ...part, text: part.text.normalize("NFC") }));
}

// The line of a note that matches best (the first with any searched word), for the snippet.
export function matchingLine(text: string, words: string[]): string {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => words.some((word) => normalize(line).includes(word))) ?? lines[0] ?? "";
}
