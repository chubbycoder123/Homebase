// Turns everything the app has into search items, with a "what · where" line for each.

import type { Assignment } from "../assignments";
import type { DailyTask } from "../daily/daily";
import type { BigEvent } from "../events/bigEvents";
import { EVENT_KINDS } from "../events/bigEvents";
import type { Feature } from "../guide/features";
import type { ClassTime } from "../schedule/schedule";
import { daysLabel, formatTime } from "../schedule/schedule";
import type { Deck } from "../study/decks";
import type { StickyNote } from "../study/notes";
import { courseName } from "../study/notes";
import type { SearchItem } from "./search";

export interface SearchSources {
  assignments: Assignment[];
  events: BigEvent[];
  dailyTasks: DailyTask[];
  notes: StickyNote[];
  decks: Deck[];
  classTimes: ClassTime[];
  features: Feature[];
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const shortDay = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

// Flashcards are found by deck and position, since cards have no ids of their own.
export function flashcardId(deckId: string, index: number): string {
  return `${deckId}#${index}`;
}


// The start of a feature's directions, to show under it in Search ("☰ More → 🎨 Theme, then
// Light / dark"): the first sentence, or just its first part if that's long.
const SHORT_WHERE_LENGTH = 60;
function whereInShort(where: string): string {
  const sentence = where.split(/\.(\s|$)/)[0].trim();
  return sentence.length <= SHORT_WHERE_LENGTH ? sentence : sentence.split(",")[0].trim();
}
export function collectSearchItems({ assignments, events, dailyTasks, notes, decks, classTimes, features }: SearchSources): SearchItem[] {
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ");
  return [
    ...assignments.map((assignment) => ({
      kind: "assignment" as const,
      id: assignment.id,
      title: assignment.title,
      detail: join("Assignment", assignment.course, `due ${dayFormat.format(assignment.due)}`),
      text: `${assignment.title} ${assignment.course}`,
    })),
    ...events.map((event) => {
      const kind = EVENT_KINDS.find((option) => option.id === event.kind)?.label ?? "Event";
      return { kind: "event" as const, id: event.id, title: event.title, detail: join("Big event", kind, event.course, dayFormat.format(event.date)), text: `${event.title} ${event.course} ${kind}` };
    }),
    ...dailyTasks.map((task) => ({ kind: "daily" as const, id: task.id, title: task.text, detail: "Daily task · Today", text: task.text })),
    ...notes.map((note) => {
      const firstLine = note.text.split("\n").find((line) => line.trim()) ?? "";
      return {
        kind: "note" as const,
        id: note.id,
        title: note.title.trim() || firstLine.trim() || "(empty note)",
        detail: join("Sticky note", courseName(note.course), shortDay.format(note.createdAt)),
        snippet: note.text,
        text: `${note.title} ${note.text} ${courseName(note.course)}`,
      };
    }),
    ...decks.flatMap((deck) =>
      deck.cards.map((card, index) => ({
        kind: "flashcard" as const,
        id: flashcardId(deck.id, index),
        title: `${card.term} — ${card.definition}`,
        detail: join("Flashcard", deck.name),
        text: `${card.term} ${card.definition} ${deck.name}`,
      })),
    ),
    ...classTimes.map((time) => ({
      kind: "class" as const,
      id: time.id,
      title: `${time.course} ${time.kind}`,
      detail: join("Class time", daysLabel(time.days), formatTime(time.start), time.room),
      text: `${time.course} ${time.kind} ${time.room}`,
    })),
    ...features.map((feature) => ({
      kind: "feature" as const,
      id: feature.id,
      title: feature.name,
      detail: join("Feature", whereInShort(feature.where)),
      text: `${feature.name} ${feature.does} ${feature.where}`,
    })),
  ];
}
