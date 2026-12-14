// The Trash: deleted notes, decks, added assignments, big events, and daily tasks, kept for 30 days
// so they can be restored.

export type TrashKind = "note" | "deck" | "assignment" | "event" | "daily" | "class";

export const TRASH_KINDS: { kind: TrashKind; label: string }[] = [
  { kind: "note", label: "Notes" },
  { kind: "deck", label: "Flashcard decks" },
  { kind: "assignment", label: "Added assignments" },
  { kind: "event", label: "Big events" },
  { kind: "daily", label: "Daily tasks" },
  { kind: "class", label: "Class times" },
];

export interface TrashItem {
  kind: TrashKind;
  // The deleted thing's own id.
  id: string;
  // What the Trash shows: a name, or the first line of a note.
  label: string;
  // A class, "General" for a note without one, or "" when it doesn't apply.
  course: string;
  // Where it was in its list, so it goes back in the same spot.
  index: number;
  deletedAt: number;
  // The deleted thing itself, checked again when it's restored.
  data: unknown;
}

export const TRASH_DAYS = 30;
const DAY_MS = 86_400_000;

// Newest first. Deleting something again replaces its old Trash entry.
export function addToTrash(trash: TrashItem[], item: TrashItem): TrashItem[] {
  return [item, ...trash.filter((other) => !(other.kind === item.kind && other.id === item.id))];
}

export function removeFromTrash(trash: TrashItem[], kind: TrashKind, id: string): TrashItem[] {
  return trash.filter((item) => !(item.kind === kind && item.id === id));
}

export function pruneTrash(trash: TrashItem[], now: Date): TrashItem[] {
  return trash.filter((item) => item.deletedAt > now.getTime() - TRASH_DAYS * DAY_MS);
}

// Puts an item back at its old spot (or the end, if the list is shorter now), replacing any copy.
export function insertAt<T extends { id: string }>(list: T[], item: T, index: number): T[] {
  const rest = list.filter((other) => other.id !== item.id);
  const at = Math.max(0, Math.min(rest.length, index));
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}

// "My note title\nmore" → "My note title"; long lines are cut short.
export function firstLine(text: string, limit = 60): string {
  const line = text.split("\n").map((part) => part.trim()).find(Boolean) ?? "";
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line;
}

export function sanitizeTrash(raw: unknown): TrashItem[] {
  if (!Array.isArray(raw)) return [];
  const kinds = TRASH_KINDS.map(({ kind }) => kind);
  return raw.filter((value): value is TrashItem => {
    const item = value as Partial<TrashItem> | null;
    return (
      kinds.includes(item?.kind as TrashKind) &&
      typeof item?.id === "string" &&
      typeof item.label === "string" &&
      typeof item.course === "string" &&
      typeof item.index === "number" &&
      typeof item.deletedAt === "number" &&
      Number.isFinite(item.deletedAt) &&
      typeof item.data === "object" &&
      item.data !== null
    );
  });
}
