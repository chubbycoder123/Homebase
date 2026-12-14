import { Fragment, useEffect, useRef, useState } from "react";
import Fold from "./layout/Fold";
import type { SectionOrder } from "./layout/tabs";
import type { Deck, Flashcard, StudySession } from "./study/decks";
import { answerCard, learnedCount, startSession } from "./study/decks";
import { extractFlashcards } from "./study/extract";
import { cardKey, describeNextReview, dueCards, nextDueAt, review, reviewSession } from "./study/review";
import NotesBoard from "./NotesBoard";
import { useShown } from "./layout/simplify";
import QuizView from "./QuizView";
import { addToNotesDeck, flashcardsFromNotes } from "./study/notes";
import { loadDecks, saveDecks } from "./storage";
import { moveToTrash, restoredDeck, takeOutOfTrash, useTrashRestore } from "./trash/bin";
import { insertAt } from "./trash/trash";
import { useSyncHold } from "./sync/hold";
import { useMinute } from "./clock";
import { plural } from "./format";

type GenerateState = { kind: "idle" } | { kind: "none-found" } | { kind: "ready"; cards: Flashcard[] };

function defaultDeckName(): string {
  return `Deck from ${new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

interface StudyViewProps {
  courses: string[];
  sectionOrder: SectionOrder["study"];
  // Goes up each time the N shortcut asks for a new sticky note.
  newNoteRequest: number;
  // Switches between Flashcards and Notes each time its count goes up (from the Guide or Search),
  // optionally showing one note.
  viewRequest: { count: number; view: "flashcards" | "notes"; noteId?: string };
}

export default function StudyView({ courses, sectionOrder, newNoteRequest, viewRequest }: StudyViewProps) {
  const [chosenView, setView] = useState<"flashcards" | "notes">("flashcards");
  // With Sticky notes hidden in 🧹 Simplify, only flashcards show.
  const notesShown = useShown()("study-notes");
  const view = notesShown ? chosenView : "flashcards";
  // The last request that already made a note, so switching views doesn't make another.
  const [handledNoteRequest, setHandledNoteRequest] = useState(0);
  const wantsNewNote = newNoteRequest !== handledNoteRequest;
  useEffect(() => {
    if (newNoteRequest > 0) setView("notes");
  }, [newNoteRequest]);
  const [decks, setDecks] = useState(loadDecks);
  // Cards come due as days pass, even while the app stays open.
  const now = useMinute();
  // The newest decks, even before React re-renders, so making cards for several classes at once keeps them all.
  const latestDecks = useRef(decks);
  latestDecks.current = decks;
  const [studying, setStudying] = useState<{ deck: Deck; session: StudySession; flipped: boolean } | null>(null);
  const [quizzing, setQuizzing] = useState<Deck | null>(null);
  useSyncHold("flashcards", studying !== null || quizzing !== null);
  useEffect(() => {
    if (viewRequest.count === 0) return;
    setView(viewRequest.view);
    // Leave a study session or quiz so the decks are showing.
    setStudying(null);
    setQuizzing(null);
  }, [viewRequest]);
  // undoTrash is a deleted deck, which leaves the Trash again if Undo is clicked.
  const [notice, setNotice] = useState<{ message: string; undoDecks?: Deck[]; undoTrash?: string } | null>(null);

  // Saves how a card went, so smarter review knows when to show it next.
  function recordReview(deckId: string, card: Flashcard, gotIt: boolean) {
    setDecks((previous) => {
      const next = previous.map((deck) => {
        if (deck.id !== deckId) return deck;
        const progress = { ...deck.progress };
        progress[cardKey(card)] = review(progress[cardKey(card)], gotIt, new Date());
        return { ...deck, progress };
      });
      saveDecks(next);
      return next;
    });
  }

  function nextReviewText(deckId: string): string | null {
    const deck = decks.find((d) => d.id === deckId);
    const next = deck ? nextDueAt(deck, now) : null;
    return next === null ? null : describeNextReview(next, now);
  }

  // Adds every definition in a class's notes to that class's notes deck; plain notes are skipped.
  function makeFlashcardsFromNotes(course: string, texts: string[]): string {
    const { cards, skippedLines } = flashcardsFromNotes(texts);
    if (cards.length === 0) {
      return "No definitions found. Write them like “Molarity: moles of solute per liter” or “A catalyst is …”.";
    }
    const result = addToNotesDeck(latestDecks.current, course, cards, crypto.randomUUID(), Date.now());
    latestDecks.current = result.decks;
    setDecks(result.decks);
    saveDecks(result.decks);
    const parts = [
      result.added > 0 ? `Added ${result.added} card${result.added === 1 ? "" : "s"} to “${result.deckName}”` : `Those cards are already in “${result.deckName}”`,
      result.added > 0 && result.duplicates > 0 ? `${result.duplicates} already there` : "",
      skippedLines > 0 ? `skipped ${skippedLines} line${skippedLines === 1 ? "" : "s"} of plain notes` : "",
    ].filter(Boolean);
    return `${parts.join(" · ")}.`;
  }

  function updateDecks(next: Deck[], message: string, undoable = false) {
    setNotice({ message, undoDecks: undoable ? decks : undefined });
    setDecks(next);
    saveDecks(next);
  }

  function undo() {
    if (notice?.undoDecks) {
      setDecks(notice.undoDecks);
      saveDecks(notice.undoDecks);
      if (notice.undoTrash) takeOutOfTrash("deck", notice.undoTrash);
      setNotice(null);
    }
  }

  function deleteDeck(deck: Deck) {
    moveToTrash({ kind: "deck", id: deck.id, label: deck.name, course: "", index: decks.indexOf(deck), data: deck });
    updateDecks(
      decks.filter((d) => d.id !== deck.id),
      `Deleted “${deck.name}”.`,
      true,
    );
    setNotice((current) => current && { ...current, undoTrash: deck.id });
  }

  useTrashRestore("deck", (item) => {
    const deck = restoredDeck(item);
    if (!deck) return;
    const next = insertAt(latestDecks.current, deck, item.index);
    setDecks(next);
    saveDecks(next);
  });

  if (studying) {
    return (
      <StudySessionView
        {...studying}
        onChange={setStudying}
        onReview={(card, gotIt) => recordReview(studying.deck.id, card, gotIt)}
        nextReview={nextReviewText(studying.deck.id)}
        onExit={() => setStudying(null)}
      />
    );
  }

  if (quizzing) {
    return (
      <QuizView
        deck={quizzing}
        onExit={() => setQuizzing(null)}
        onStudyMissed={(missed) => {
          // Studies just the missed cards, as a temporary deck.
          const missedDeck = { ...quizzing, name: `${quizzing.name}: missed in quiz`, cards: missed };
          setQuizzing(null);
          setStudying({ deck: missedDeck, session: startSession(missedDeck), flipped: false });
        }}
      />
    );
  }

  return (
    <div>
      <h2 className="view-title">Study</h2>

      {notesShown && (
        <div className="study-switch" role="tablist" aria-label="Study tools">
          <button type="button" role="tab" aria-selected={view === "flashcards"} className={view === "flashcards" ? "small" : "secondary small"} onClick={() => setView("flashcards")}>
            Flashcards
          </button>
          <button type="button" role="tab" aria-selected={view === "notes"} className={view === "notes" ? "small" : "secondary small"} onClick={() => setView("notes")}>
            Notes
          </button>
        </div>
      )}

      {view === "notes" ? (
        <NotesBoard courses={courses} onMakeFlashcards={makeFlashcardsFromNotes} addNoteNow={wantsNewNote} onNoteAdded={() => setHandledNoteRequest(newNoteRequest)} reveal={{ count: viewRequest.count, id: viewRequest.noteId }} />
      ) : (
        <>
          {notice && (
            <div className="notice" role="status">
              <span>{notice.message}</span>
              {notice.undoDecks && (
                <button type="button" className="link-button" onClick={undo}>
                  Undo
                </button>
              )}
            </div>
          )}

          {sectionOrder.map((section) =>
            section === "maker" ? (
              <Fold key="maker" id="study:maker" title="Make flashcards" summary="Paste your notes to turn them into cards" defaultOpen={decks.length === 0}>
                <FlashcardMaker onSave={(deck) => updateDecks([deck, ...decks], `Saved “${deck.name}” with ${plural(deck.cards.length, "card")}.`)} />
              </Fold>
            ) : (
              <Fragment key="decks">
              <section className="section">
                <div className="section-header">
                  <h2>
                    Your decks <span className="count">{decks.length}</span>
                  </h2>
                </div>
                {decks.length === 0 ? (
                  <p className="status">No decks yet. Paste some notes above to make your first one.</p>
                ) : (
                  <ul className="assignments">
                    {decks.map((deck) => {
                      const due = dueCards(deck, now).length;
                      return (
                        <li key={deck.id} className="deck" data-search-id={`deck:${deck.id}`}>
                          <div className="assignment-text">
                            <span className="title">{deck.name}</span>
                            <div className="meta">
                              {plural(deck.cards.length, "card")} ·{" "}
                              {due > 0 ? <strong className="due-count">{due} due today</strong> : `all caught up, next review ${nextReviewText(deck.id) ?? "today"}`}
                            </div>
                          </div>
                          <div className="deck-actions">
                            {due > 0 ? (
                              <button type="button" className="small" onClick={() => setStudying({ deck, session: reviewSession(deck, new Date()), flipped: false })}>
                                Study
                              </button>
                            ) : (
                              <button type="button" className="secondary small" onClick={() => setStudying({ deck, session: startSession(deck), flipped: false })}>
                                Study all
                              </button>
                            )}
                            <button type="button" className="small" onClick={() => setQuizzing(deck)}>
                              Quiz
                            </button>
                            <button
                              type="button"
                              className="secondary small"
                              onClick={() => deleteDeck(deck)}
                            >
                              Delete
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              </Fragment>
            ),
          )}
        </>
      )}
    </div>
  );
}

function FlashcardMaker({ onSave }: { onSave: (deck: Deck) => void }) {
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<GenerateState>({ kind: "idle" });
  useSyncHold("flashcard preview", state.kind === "ready");
  const [deckName, setDeckName] = useState(defaultDeckName);

  function generate() {
    const cards = extractFlashcards(notes);
    setState(cards.length === 0 ? { kind: "none-found" } : { kind: "ready", cards });
  }

  function save() {
    if (state.kind !== "ready" || state.cards.length === 0) {
      return;
    }
    onSave({ id: crypto.randomUUID(), name: deckName.trim() || defaultDeckName(), createdAt: Date.now(), cards: state.cards });
    setNotes("");
    setDeckName(defaultDeckName());
    setState({ kind: "idle" });
  }

  return (
    <section className="section">
      <div className="setup">
        <label htmlFor="notes">Make flashcards from your notes</label>
        <textarea
          id="notes"
          rows={8}
          placeholder={"Osmosis: the diffusion of water across a membrane\nMolarity - moles of solute per liter of solution\nEntropy is the disorder of a system."}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          aria-describedby="notes-help"
        />
        <p id="notes-help" className="help">
          Makes a card for each definition written like <strong>Term: definition</strong>, <strong>Term - definition</strong>, or{" "}
          <strong>Term is a / means / refers to …</strong>. Bulleted and numbered lists work too.
        </p>
        <button type="button" onClick={generate} disabled={!notes.trim()}>
          Make flashcards
        </button>
      </div>

      {state.kind === "none-found" && (
        <p className="error" role="alert">
          No definitions found. Write them as "Term: definition" or "Term is …", one per line, and try again.
        </p>
      )}
      {state.kind === "ready" && (
        <div className="card-preview">
          <h3>
            {plural(state.cards.length, "card")}. Remove any you don't want, then save.
          </h3>
          <ul className="preview-list">
            {state.cards.map((card, index) => (
              <li key={`${card.term}-${index}`}>
                <div>
                  <strong>{card.term}</strong>
                  <p>{card.definition}</p>
                </div>
                <button
                  type="button"
                  className="secondary small"
                  aria-label={`Remove card “${card.term}”`}
                  onClick={() => setState({ kind: "ready", cards: state.cards.filter((_, i) => i !== index) })}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="setup">
            <label htmlFor="deck-name">Deck name</label>
            <input id="deck-name" type="text" value={deckName} onChange={(event) => setDeckName(event.target.value)} />
            <button type="button" onClick={save} disabled={state.cards.length === 0}>
              Save deck
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

interface StudySessionProps {
  deck: Deck;
  session: StudySession;
  flipped: boolean;
  onChange: (next: { deck: Deck; session: StudySession; flipped: boolean }) => void;
  // Records each answer for smarter review.
  onReview: (card: Flashcard, gotIt: boolean) => void;
  nextReview: string | null;
  onExit: () => void;
}

function StudySessionView({ deck, session, flipped, onChange, onReview, nextReview, onExit }: StudySessionProps) {
  const current = session.queue[0];
  const card = current === undefined ? undefined : deck.cards[current];

  function answer(gotIt: boolean) {
    if (card) {
      onReview(card, gotIt);
    }
    onChange({ deck, session: answerCard(session, gotIt), flipped: false });
  }

  return (
    <div>
      <header className="header">
        <h2 className="view-title">{deck.name}</h2>
        <button type="button" className="secondary" onClick={onExit}>
          Back to decks
        </button>
      </header>
      <p className="status">
        Learned {learnedCount(session)} of {session.total}
      </p>

      {card ? (
        <>
          <button
            type="button"
            className={`flashcard ${flipped ? "flipped" : ""}`}
            onClick={() => onChange({ deck, session, flipped: !flipped })}
            aria-label={flipped ? `Definition: ${card.definition}. Click to show the term.` : `Term: ${card.term}. Click to show the definition.`}
          >
            <span className="flashcard-side">{flipped ? "Definition" : "Term"}</span>
            <span className="flashcard-text">{flipped ? card.definition : card.term}</span>
            {!flipped && <span className="flashcard-hint">Click to flip</span>}
          </button>
          {flipped && (
            <div className="timer-controls">
              <button type="button" className="secondary" onClick={() => answer(false)}>
                Again
              </button>
              <button type="button" onClick={() => answer(true)}>
                Got it
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="flashcard done">
          <span className="flashcard-text">{session.total === 0 ? "Nothing due right now." : `All ${session.total} cards done for now!`}</span>
          {nextReview && <span className="flashcard-hint">Next review: {nextReview}</span>}
          <div className="timer-controls">
            <button type="button" onClick={() => onChange({ deck, session: startSession(deck), flipped: false })}>
              Study all cards
            </button>
            <button type="button" className="secondary" onClick={onExit}>
              Back to decks
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
