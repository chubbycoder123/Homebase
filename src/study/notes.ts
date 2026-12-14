// Sticky notes for each class: where they sit on the board, how they're arranged, and how
// their definitions become flashcards.

import type { Deck, Flashcard } from "./decks";
import { extractFlashcards } from "./extract";
import { cardKey } from "./review";

export const NOTE_COLORS = ["yellow", "pink", "blue", "green"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export interface StickyNote {
  id: string;
  course: string; // "" for General
  // An optional label shown in bold. It isn't scanned for definitions.
  title: string;
  text: string;
  color: NoteColor;
  x: number;
  y: number;
  createdAt: number;
  updatedAt: number;
}

export const NOTE_WIDTH = 220;
export const NOTE_HEIGHT = 240;
const GAP = 18;
export const MAX_NOTE_LENGTH = 5000;
export const MAX_TITLE_LENGTH = 80;

export const GENERAL = "General";

export function courseName(course: string): string {
  return course || GENERAL;
}

// Lines notes up in a grid that fits the board, newest first.
export function arrangeByDate(notes: StickyNote[], boardWidth: number): StickyNote[] {
  const columns = Math.max(1, Math.floor((boardWidth - GAP) / (NOTE_WIDTH + GAP)));
  const order = [...notes].sort((a, b) => b.createdAt - a.createdAt);
  return order.map((note, index) => ({
    ...note,
    x: GAP + (index % columns) * (NOTE_WIDTH + GAP),
    y: GAP + Math.floor(index / columns) * (NOTE_HEIGHT + GAP),
  }));
}

// A spot for a new note: the first grid cell no other note is sitting on.
export function freeSpot(notes: StickyNote[], boardWidth: number): { x: number; y: number } {
  const columns = Math.max(1, Math.floor((boardWidth - GAP) / (NOTE_WIDTH + GAP)));
  for (let index = 0; ; index++) {
    const x = GAP + (index % columns) * (NOTE_WIDTH + GAP);
    const y = GAP + Math.floor(index / columns) * (NOTE_HEIGHT + GAP);
    const taken = notes.some((note) => Math.abs(note.x - x) < NOTE_WIDTH / 2 && Math.abs(note.y - y) < NOTE_HEIGHT / 2);
    if (!taken) return { x, y };
  }
}

// Keeps a dragged note on the board.
export function clampPosition(x: number, y: number, boardWidth: number): { x: number; y: number } {
  return { x: Math.round(Math.min(Math.max(0, x), Math.max(0, boardWidth - NOTE_WIDTH))), y: Math.round(Math.max(0, y)) };
}

// Finds every line written as a definition. Other lines (plain notes) are counted as skipped.
export function flashcardsFromNotes(texts: string[]): { cards: Flashcard[]; skippedLines: number } {
  const lines = texts.flatMap((text) => text.split(/\r?\n/)).filter((line) => line.trim() !== "");
  const definitionLines = lines.filter((line) => extractFlashcards(line).length > 0).length;
  return { cards: extractFlashcards(texts.join("\n")), skippedLines: lines.length - definitionLines };
}

// Groups chosen notes by class, so each class's definitions go into that class's deck.
export function notesByClass(notes: StickyNote[]): { course: string; texts: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const note of notes) {
    groups.set(note.course, [...(groups.get(note.course) ?? []), note.text]);
  }
  return [...groups.entries()].map(([course, texts]) => ({ course, texts }));
}

// Adds cards to the class's notes deck (making it if needed), skipping terms already in it.
export function addToNotesDeck(decks: Deck[], course: string, cards: Flashcard[], newId: string, now: number): { decks: Deck[]; deckName: string; added: number; duplicates: number } {
  const deckName = `${courseName(course)} notes`;
  const existing = decks.find((deck) => deck.name === deckName);
  const known = new Set((existing?.cards ?? []).map(cardKey));
  const fresh: Flashcard[] = [];
  for (const card of cards) {
    if (!known.has(cardKey(card))) {
      known.add(cardKey(card));
      fresh.push(card);
    }
  }
  const updated = existing
    ? decks.map((deck) => (deck === existing ? { ...deck, cards: [...deck.cards, ...fresh] } : deck))
    : fresh.length > 0
      ? [{ id: newId, name: deckName, createdAt: now, cards: fresh }, ...decks]
      : decks;
  return { decks: updated, deckName, added: fresh.length, duplicates: cards.length - fresh.length };
}

export function sanitizeNotes(raw: unknown): StickyNote[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): StickyNote[] => {
    const note = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const numbers = [note.x, note.y, note.createdAt, note.updatedAt];
    if (typeof note.id !== "string" || typeof note.text !== "string" || typeof note.course !== "string" || !numbers.every((n) => typeof n === "number" && Number.isFinite(n))) {
      return [];
    }
    return [
      {
        id: note.id,
        course: note.course,
        title: typeof note.title === "string" ? note.title.slice(0, MAX_TITLE_LENGTH) : "",
        text: note.text.slice(0, MAX_NOTE_LENGTH),
        color: NOTE_COLORS.includes(note.color as NoteColor) ? (note.color as NoteColor) : "yellow",
        x: Math.max(0, note.x as number),
        y: Math.max(0, note.y as number),
        createdAt: note.createdAt as number,
        updatedAt: note.updatedAt as number,
      },
    ];
  });
}
