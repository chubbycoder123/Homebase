// Moving things into and out of the saved Trash. Restoring hands the item to the part of the app it
// came from, if that part is on screen, so it reappears without a reload (and a running focus timer
// keeps going); otherwise the item is put straight back into storage for next time.

import { useEffect, useRef } from "react";
import { isDailyTask } from "../daily/daily";
import type { DailyTask } from "../daily/daily";
import type { SavedEvent } from "../events/bigEvents";
import { isSavedEvent } from "../events/bigEvents";
import type { ManualAssignment } from "../manualAssignments";
import type { ClassTime } from "../schedule/schedule";
import { sanitizeClassTimes } from "../schedule/schedule";
import { sanitizeManualAssignments } from "../manualAssignments";
import {
  loadClassTimes,
  loadDailyList,
  loadDecks,
  loadManualAssignments,
  loadNotes,
  loadSavedEvents,
  loadTrash,
  saveClassTimes,
  saveDailyList,
  saveDecks,
  saveManualAssignments,
  saveNotes,
  saveSavedEvents,
  saveTrash,
} from "../storage";
import type { Deck } from "../study/decks";
import { isDeck } from "../study/decks";
import type { StickyNote } from "../study/notes";
import { sanitizeNotes } from "../study/notes";
import { sanitizeProgress } from "../study/review";
import type { TrashItem, TrashKind } from "./trash";
import { addToTrash, insertAt, pruneTrash, removeFromTrash } from "./trash";

export const TRASH_CHANGED = "coursework:trash-changed";
const RESTORE = "coursework:restore";

interface RestoreDetail {
  item: TrashItem;
  handled: boolean;
}

function changed() {
  window.dispatchEvent(new Event(TRASH_CHANGED));
}

export function moveToTrash(item: Omit<TrashItem, "deletedAt">): void {
  const now = new Date();
  saveTrash(addToTrash(pruneTrash(loadTrash(), now), { ...item, deletedAt: now.getTime() }));
  changed();
}

// For Undo right after deleting: the item is back, so it leaves the Trash.
export function takeOutOfTrash(kind: TrashKind, id: string): void {
  saveTrash(removeFromTrash(loadTrash(), kind, id));
  changed();
}

export function deleteForever(item: TrashItem): void {
  takeOutOfTrash(item.kind, item.id);
}

export function emptyTrash(): void {
  saveTrash([]);
  changed();
}

// The restored thing, checked the same way saved data is checked when the app loads.
export function restoredNote(item: TrashItem): StickyNote | null {
  return sanitizeNotes([item.data])[0] ?? null;
}

export function restoredDeck(item: TrashItem): Deck | null {
  if (!isDeck(item.data)) return null;
  return { ...item.data, progress: sanitizeProgress(item.data.progress) };
}

export function restoredAssignment(item: TrashItem): ManualAssignment | null {
  return sanitizeManualAssignments([item.data])[0] ?? null;
}

export function restoredEvent(item: TrashItem): SavedEvent | null {
  return isSavedEvent(item.data) ? item.data : null;
}

export function restoredClass(item: TrashItem): ClassTime | null {
  return sanitizeClassTimes([item.data])[0] ?? null;
}

export function restoredTask(item: TrashItem): DailyTask | null {
  return isDailyTask(item.data) ? item.data : null;
}

// Used when the part of the app the item belongs to isn't on screen.
function restoreToStorage(item: TrashItem): void {
  switch (item.kind) {
    case "note": {
      const note = restoredNote(item);
      if (note) saveNotes(insertAt(loadNotes(), note, item.index));
      break;
    }
    case "deck": {
      const deck = restoredDeck(item);
      if (deck) saveDecks(insertAt(loadDecks(), deck, item.index));
      break;
    }
    case "assignment": {
      const assignment = restoredAssignment(item);
      if (assignment) saveManualAssignments(insertAt(loadManualAssignments(), assignment, item.index));
      break;
    }
    case "event": {
      const event = restoredEvent(item);
      if (event) saveSavedEvents(insertAt(loadSavedEvents(), event, item.index));
      break;
    }
    case "class": {
      const time = restoredClass(item);
      if (time) saveClassTimes(insertAt(loadClassTimes(), time, item.index));
      break;
    }
    case "daily": {
      const task = restoredTask(item);
      const list = loadDailyList();
      if (task) saveDailyList({ ...list, tasks: insertAt(list.tasks, task, item.index) });
      break;
    }
  }
}

export function restoreFromTrash(item: TrashItem): void {
  const detail: RestoreDetail = { item, handled: false };
  window.dispatchEvent(new CustomEvent<RestoreDetail>(RESTORE, { detail }));
  if (!detail.handled) restoreToStorage(item);
  takeOutOfTrash(item.kind, item.id);
}

// Lets a part of the app put restored items of one kind back into what it's showing.
export function useTrashRestore(kind: TrashKind, restore: (item: TrashItem) => void): void {
  const latest = useRef(restore);
  useEffect(() => {
    latest.current = restore;
  });
  useEffect(() => {
    function handle(event: Event) {
      const detail = (event as CustomEvent<RestoreDetail>).detail;
      if (detail.item.kind !== kind || detail.handled) return;
      latest.current(detail.item);
      detail.handled = true;
    }
    window.addEventListener(RESTORE, handle);
    return () => window.removeEventListener(RESTORE, handle);
  }, [kind]);
}
