import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import type { NoteColor, StickyNote } from "./study/notes";
import { arrangeByDate, clampPosition, courseName, freeSpot, GENERAL, MAX_NOTE_LENGTH, MAX_TITLE_LENGTH, NOTE_COLORS, NOTE_HEIGHT, notesByClass } from "./study/notes";
import { loadNotes, saveNotes } from "./storage";
import { moveToTrash, restoredNote, takeOutOfTrash, useTrashRestore } from "./trash/bin";
import { firstLine, insertAt } from "./trash/trash";

const ALL = "__all__";
const MIN_BOARD_HEIGHT = 520;
const KEY_STEP = 12;

const stampFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// A slight, steady tilt per note, so the board looks like real Post-its.
function tilt(id: string): number {
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return ((Math.abs(hash) % 7) - 3) * 0.6;
}

interface NotesBoardProps {
  courses: string[];
  // Adds a class's definitions to flashcards; returns a message describing what happened.
  onMakeFlashcards: (course: string, texts: string[]) => string;
  // True when the N shortcut asked for a new note; onNoteAdded is called once it's made.
  addNoteNow: boolean;
  onNoteAdded: () => void;
  // Shows a note found by Search: switches the filter to All and brings it to the front.
  reveal: { count: number; id?: string };
}

interface Drag {
  id: string;
  pointerId: number;
  offsetX: number;
  offsetY: number;
}

export default function NotesBoard({ courses, onMakeFlashcards, addNoteNow, onNoteAdded, reveal }: NotesBoardProps) {
  const [notes, setNotes] = useState(loadNotes);
  // Always the newest notes, even between renders (a fast drag can end before React re-renders).
  const latest = useRef(notes);
  const [filter, setFilter] = useState(ALL);
  const [newCourse, setNewCourse] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  // Front-to-back order: the last id is drawn on top.
  const [stack, setStack] = useState<string[]>([]);
  // undoTrash is the deleted note, which leaves the Trash again if Undo is clicked.
  const [notice, setNotice] = useState<{ message: string; undo?: StickyNote[]; undoTrash?: string; error?: boolean } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // Choosing mode: pick specific notes to make flashcards from.
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  const classes = useMemo(() => [...new Set([...courses, ...notes.map((note) => note.course).filter(Boolean)])].sort(), [courses, notes]);
  const visible = filter === ALL ? notes : notes.filter((note) => note.course === filter);
  const boardHeight = Math.max(MIN_BOARD_HEIGHT, ...visible.map((note) => note.y + NOTE_HEIGHT + 40));

  // New notes go to the class being viewed.
  useEffect(() => {
    if (filter !== ALL) setNewCourse(filter);
  }, [filter]);

  function show(next: StickyNote[]) {
    latest.current = next;
    setNotes(next);
  }

  function persist(next: StickyNote[]) {
    show(next);
    if (!saveNotes(next)) {
      setNotice({ message: "Your browser is out of storage space, so the latest change wasn't saved.", error: true });
    }
  }

  function updateNote(id: string, changes: Partial<StickyNote>, save = true) {
    const edited = changes.text !== undefined || changes.title !== undefined;
    const next = latest.current.map((note) => (note.id === id ? { ...note, ...changes, updatedAt: edited ? Date.now() : note.updatedAt } : note));
    if (save) persist(next);
    else show(next);
  }

  function bringToFront(id: string) {
    setSelectedId(id);
    setStack((previous) => [...previous.filter((other) => other !== id), id]);
  }

  useEffect(() => {
    if (reveal.count === 0 || !reveal.id) return;
    setFilter(ALL);
    bringToFront(reveal.id);
    // Runs only for a new search result (bringToFront is safe to call from here).
  }, [reveal]);

  function boardWidth(): number {
    return board.current?.clientWidth ?? 700;
  }

  function addNote() {
    const now = Date.now();
    const spot = freeSpot(visible, boardWidth());
    const note: StickyNote = { id: crypto.randomUUID(), course: newCourse, title: "", text: "", color: "yellow", ...spot, createdAt: now, updatedAt: now };
    persist([...latest.current, note]);
    if (filter !== ALL && filter !== newCourse) setFilter(newCourse);
    bringToFront(note.id);
    setFocusId(note.id);
    setNotice(null);
  }

  // Guarded so one request makes exactly one note, even if React runs this effect twice.
  const addedForRequest = useRef(false);
  useEffect(() => {
    if (!addNoteNow) {
      addedForRequest.current = false;
      return;
    }
    if (addedForRequest.current) return;
    addedForRequest.current = true;
    addNote();
    onNoteAdded();
    board.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  function removeNote(note: StickyNote) {
    // Blank notes aren't worth keeping in the Trash.
    const blank = !note.title.trim() && !note.text.trim();
    if (!blank) {
      moveToTrash({ kind: "note", id: note.id, label: note.title.trim() || firstLine(note.text), course: courseName(note.course), index: latest.current.findIndex((other) => other.id === note.id), data: note });
    }
    setNotice({ message: `Deleted a ${courseName(note.course)} note.`, undo: latest.current, undoTrash: blank ? undefined : note.id });
    persist(latest.current.filter((other) => other.id !== note.id));
  }

  useTrashRestore("note", (item) => {
    const note = restoredNote(item);
    if (note) persist(insertAt(latest.current, note, item.index));
  });

  function arrange() {
    const arranged = new Map(arrangeByDate(visible, boardWidth()).map((note) => [note.id, note]));
    setNotice({ message: "Arranged newest first.", undo: latest.current });
    persist(latest.current.map((note) => arranged.get(note.id) ?? note));
  }

  function makeFlashcards(course: string, texts: string[]) {
    setNotice({ message: onMakeFlashcards(course, texts) });
  }

  function toggleChosen(id: string) {
    setChosen((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function stopChoosing() {
    setChoosing(false);
    setChosen(new Set());
  }

  // Each chosen note's definitions go into its own class's deck.
  function makeFlashcardsFromChosen() {
    const groups = notesByClass(latest.current.filter((note) => chosen.has(note.id)));
    setNotice({ message: groups.map(({ course, texts }) => `${courseName(course)}: ${onMakeFlashcards(course, texts)}`).join(" ") });
    stopChoosing();
  }

  // Dragging by the top strip moves a note; the board keeps it in bounds.
  function startDrag(event: PointerEvent<HTMLDivElement>, note: StickyNote) {
    if ((event.target as HTMLElement).closest("button")) return;
    const rect = board.current?.getBoundingClientRect();
    if (!rect) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: note.id, pointerId: event.pointerId, offsetX: event.clientX - rect.left - note.x, offsetY: event.clientY - rect.top - note.y };
    setDragging(note.id);
    bringToFront(note.id);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    const rect = board.current?.getBoundingClientRect();
    if (!current || current.pointerId !== event.pointerId || !rect) return;
    const position = clampPosition(event.clientX - rect.left - current.offsetX, event.clientY - rect.top - current.offsetY, rect.width);
    updateNote(current.id, position, false);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(null);
    persist(latest.current);
  }

  // Arrow keys move a note too (hold Shift for bigger steps).
  function moveWithKeys(event: KeyboardEvent<HTMLDivElement>, note: StickyNote) {
    const step = event.shiftKey ? KEY_STEP * 4 : KEY_STEP;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    updateNote(note.id, clampPosition(note.x + move[0], note.y + move[1], boardWidth()));
  }

  const ordered = [...visible].sort((a, b) => stack.indexOf(a.id) - stack.indexOf(b.id));

  return (
    <section className="notes" aria-labelledby="notes-title">
      <div className="section-header">
        <h2 id="notes-title" className="view-title">
          Notes
        </h2>
        <div className="notes-actions">
          <label htmlFor="new-note-class" className="visually-hidden">
            Class for the new note
          </label>
          <select id="new-note-class" value={newCourse} onChange={(event) => setNewCourse(event.target.value)}>
            <option value="">{GENERAL}</option>
            {classes.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button type="button" className="small" onClick={addNote}>
            + New note
          </button>
        </div>
      </div>

      <div className="note-filters" role="tablist" aria-label="Show notes for">
        {[ALL, ...classes, ""].map((value) => {
          const count = value === ALL ? notes.length : notes.filter((note) => note.course === value).length;
          if (value === "" && count === 0 && filter !== "") return null;
          return (
            <button key={value || "general"} type="button" role="tab" aria-selected={filter === value} className={filter === value ? "small" : "secondary small"} onClick={() => setFilter(value)}>
              {value === ALL ? "All" : courseName(value)} <span className="count">{count}</span>
            </button>
          );
        })}
      </div>

      {choosing && (
        <div className="choosing-bar" role="status">
          <span>
            <strong>Choose notes:</strong> click notes to check them. {chosen.size} chosen.
          </span>
          <button type="button" className="small" onClick={makeFlashcardsFromChosen} disabled={chosen.size === 0}>
            Make flashcards from {chosen.size} note{chosen.size === 1 ? "" : "s"}
          </button>
          <button type="button" className="secondary small" onClick={stopChoosing}>
            Cancel
          </button>
        </div>
      )}

      <div className="notes-toolbar">
        {!choosing && visible.length > 0 && (
          <button type="button" className="secondary small" onClick={() => setChoosing(true)}>
            Choose notes for flashcards
          </button>
        )}
        <button type="button" className="secondary small" onClick={arrange} disabled={visible.length < 2}>
          Arrange by date
        </button>
        {filter !== ALL && visible.length > 0 && (
          <button
            type="button"
            className="secondary small"
            onClick={() =>
              makeFlashcards(
                filter,
                visible.map((note) => note.text),
              )
            }
          >
            Make flashcards from all {courseName(filter)} notes
          </button>
        )}
        <span className="help">Drag a note by its top strip · type right on it · it saves as you go</span>
      </div>

      {notice && (
        <p className={notice.error ? "field-error notes-notice" : "daily-undo notes-notice"} role="status">
          {notice.message}{" "}
          {notice.undo && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                persist(notice.undo!);
                if (notice.undoTrash) takeOutOfTrash("note", notice.undoTrash);
                setNotice(null);
              }}
            >
              Undo
            </button>
          )}
        </p>
      )}

      <div
        ref={board}
        className="note-board"
        style={{ height: boardHeight }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) setSelectedId(null);
        }}
      >
        {visible.length === 0 && (
          <p className="note-board-empty">
            No {filter === ALL ? "" : `${courseName(filter)} `}notes yet. Click <strong>+ New note</strong> to stick one on the board.
          </p>
        )}
        {ordered.map((note, index) => (
          <article
            key={note.id}
            data-search-id={`note:${note.id}`}
            className={`note note-${note.color} ${selectedId === note.id ? "selected" : ""} ${dragging === note.id ? "dragging" : ""} ${choosing ? "choosing" : ""} ${chosen.has(note.id) ? "chosen" : ""}`}
            style={{ left: note.x, top: note.y, zIndex: index + 1, "--tilt": `${tilt(note.id)}deg` } as CSSProperties}
            onPointerDown={() => bringToFront(note.id)}
            onClick={(event) => {
              if (choosing && !(event.target as HTMLElement).closest("button, input[type=checkbox]")) toggleChosen(note.id);
            }}
            aria-label={`${courseName(note.course)} note${note.title ? ` “${note.title}”` : ""} from ${stampFormat.format(note.createdAt)}`}
          >
            <div
              className="note-grab"
              onPointerDown={(event) => startDrag(event, note)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(event) => moveWithKeys(event, note)}
              tabIndex={0}
              role="group"
              aria-label="Drag to move this note, or use the arrow keys"
            >
              {choosing && (
                <input type="checkbox" className="note-check" checked={chosen.has(note.id)} onChange={() => toggleChosen(note.id)} aria-label="Choose this note for flashcards" />
              )}
              <span className="note-class">{courseName(note.course)}</span>
              <span className="note-buttons">
                <button
                  type="button"
                  className="note-button"
                  title="Change color"
                  aria-label="Change note color"
                  onClick={() => updateNote(note.id, { color: NOTE_COLORS[(NOTE_COLORS.indexOf(note.color) + 1) % NOTE_COLORS.length] as NoteColor })}
                >
                  ●
                </button>
                <button type="button" className="note-button" title="Make flashcards from this note" aria-label="Make flashcards from this note" onClick={() => makeFlashcards(note.course, [note.text])}>
                  🃏
                </button>
                <button type="button" className="note-button" title="Delete note" aria-label="Delete note" onClick={() => removeNote(note)}>
                  ×
                </button>
              </span>
            </div>
            <input
              type="text"
              className="note-title"
              value={note.title}
              maxLength={MAX_TITLE_LENGTH}
              placeholder="Title"
              aria-label={`${courseName(note.course)} note title`}
              onChange={(event) => updateNote(note.id, { title: event.target.value })}
              onFocus={() => bringToFront(note.id)}
              readOnly={choosing}
            />
            <textarea
              readOnly={choosing}
              className="note-text"
              value={note.text}
              maxLength={MAX_NOTE_LENGTH}
              placeholder={"Type here…\nMolarity: moles of solute per liter"}
              aria-label={`${courseName(note.course)} note text`}
              onChange={(event) => updateNote(note.id, { text: event.target.value })}
              onFocus={() => bringToFront(note.id)}
              autoFocus={focusId === note.id}
            />
            <time className="note-stamp" dateTime={new Date(note.createdAt).toISOString()} title={note.updatedAt !== note.createdAt ? `Edited ${stampFormat.format(note.updatedAt)}` : undefined}>
              {stampFormat.format(note.createdAt)}
            </time>
          </article>
        ))}
      </div>
    </section>
  );
}
