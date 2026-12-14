// @vitest-environment jsdom
// The Study tab, feature by feature: making a deck from notes (with the preview, removing cards,
// and naming it), studying with flips and smarter review, cards coming due again while the app
// stays open, quizzes and studying what was missed, deleting with Undo and the Trash, and sticky
// notes turned into flashcards (2026-11-08 sweep).

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { extractFlashcards } from "./study/extract";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

// Monday, November 9, 2026 at 4 PM.
const START = new Date(2026, 10, 9, 16, 0);
const DAY = 86_400_000;

let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(START);
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  });
const click = async (element: Element) => {
  await act(async () => fireEvent.click(element));
  await settle();
};
const type = (element: Element, value: string) => act(async () => fireEvent.change(element, { target: { value } }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });

// Moves the clock forward. Long waits (hours, days) jump straight there and let the app notice,
// instead of running every timer tick along the way.
async function passTime(ms: number) {
  await act(async () => {
    if (ms > 30 * 60_000) {
      vi.setSystemTime(new Date(Date.now() + ms));
      await vi.advanceTimersByTimeAsync(15_000);
    } else {
      await vi.advanceTimersByTimeAsync(ms);
    }
  });
  await settle();
}

async function openStudyTab() {
  await act(async () => {
    render(<App />);
  });
  await settle();
  await click(screen.getByRole("tab", { name: /Study/ }));
}

const NOTES = "Osmosis: water moving across a membrane\nMolarity - moles of solute per liter\nEntropy is the disorder of a system";

async function makeDeck(notes: string, name?: string) {
  await type(screen.getByLabelText("Make flashcards from your notes"), notes);
  await click(button("Make flashcards"));
  if (name) await type(screen.getByLabelText("Deck name"), name);
  await click(button("Save deck"));
}

const deckRow = (name: string) => screen.getByText(name, { selector: ".deck .title" }).closest("li")!;

describe("making a deck", () => {
  it("previews the cards, lets you remove one and name the deck, then lists it", async () => {
    await openStudyTab();
    await type(screen.getByLabelText("Make flashcards from your notes"), NOTES);
    await click(button("Make flashcards"));
    expect(screen.getByText("3 cards. Remove any you don't want, then save.")).toBeTruthy();
    await click(button("Remove card “Entropy”"));
    expect(screen.getByText("2 cards. Remove any you don't want, then save.")).toBeTruthy();
    await type(screen.getByLabelText("Deck name"), "CHEM 202 unit 3");
    await click(button("Save deck"));

    expect(screen.getByText("Saved “CHEM 202 unit 3” with 2 cards.")).toBeTruthy();
    expect(deckRow("CHEM 202 unit 3").textContent).toContain("2 cards · 2 due today");
    expect(screen.getByRole("heading", { name: /Your decks/ }).textContent).toContain("1");
    cleanup();
    await openStudyTab();
    expect(deckRow("CHEM 202 unit 3")).toBeTruthy();
  });

  it("says “1 card”, not “1 cards”", async () => {
    await openStudyTab();
    await type(screen.getByLabelText("Make flashcards from your notes"), "Osmosis: water moving across a membrane");
    await click(button("Make flashcards"));
    expect(screen.getByText("1 card. Remove any you don't want, then save.")).toBeTruthy();
    await type(screen.getByLabelText("Deck name"), "Tiny");
    await click(button("Save deck"));
    expect(screen.getByText("Saved “Tiny” with 1 card.")).toBeTruthy();
    expect(deckRow("Tiny").textContent).toContain("1 card · 1 due today");
  });

  it("explains when the notes have no definitions", async () => {
    await openStudyTab();
    await type(screen.getByLabelText("Make flashcards from your notes"), "just some thoughts\nnothing defined here");
    await click(button("Make flashcards"));
    expect(screen.getByRole("alert").textContent).toContain("No definitions found");
  });
});

describe("studying", () => {
  it("flips cards, counts what's learned, and is caught up afterwards", async () => {
    await openStudyTab();
    await makeDeck(NOTES, "Bio");
    await click(within(deckRow("Bio")).getByRole("button", { name: "Study" }));
    expect(screen.getByText("Learned 0 of 3")).toBeTruthy();
    for (let card = 0; card < 3; card++) {
      await click(document.querySelector(".flashcard")!);
      await click(button("Got it"));
    }
    expect(screen.getByText("All 3 cards done for now!")).toBeTruthy();
    expect(screen.getByText(/Next review:/)).toBeTruthy();
    await click(screen.getAllByRole("button", { name: "Back to decks" })[0]);
    expect(deckRow("Bio").textContent).toContain("all caught up, next review");
    expect(within(deckRow("Bio")).getByRole("button", { name: "Study all" })).toBeTruthy();
  });

  it("brings a card back in the same session after Again", async () => {
    await openStudyTab();
    await makeDeck("Osmosis: water moving across a membrane\nMolarity - moles of solute per liter", "Two");
    await click(within(deckRow("Two")).getByRole("button", { name: "Study" }));
    await click(document.querySelector(".flashcard")!);
    await click(button("Again"));
    expect(screen.getByText("Learned 0 of 2")).toBeTruthy();
    await click(document.querySelector(".flashcard")!);
    await click(button("Got it"));
    await click(document.querySelector(".flashcard")!);
    await click(button("Got it"));
    expect(screen.getByText("Learned 2 of 2")).toBeTruthy();
    expect(screen.getByText("All 2 cards done for now!")).toBeTruthy();
  });

  it("shows cards as due again on a later day without reopening the app", async () => {
    await openStudyTab();
    await makeDeck("Osmosis: water moving across a membrane", "Later");
    await click(within(deckRow("Later")).getByRole("button", { name: "Study" }));
    await click(document.querySelector(".flashcard")!);
    await click(button("Got it"));
    await click(screen.getAllByRole("button", { name: "Back to decks" })[0]);
    expect(deckRow("Later").textContent).not.toContain("due today");

    await passTime(4 * DAY);
    expect(deckRow("Later").textContent).toContain("1 due today");
  });
});

describe("quizzes", () => {
  // Answers each question right, except the ones whose term is in wrongFor.
  async function takeQuiz(cards: Record<string, string>, wrongFor: string[] = []) {
    for (let question = 0; question < Object.keys(cards).length; question++) {
      const prompt = document.querySelector(".quiz-prompt")!.textContent!;
      const term = Object.keys(cards).find((each) => each === prompt || cards[each] === prompt)!;
      const answerWrong = wrongFor.includes(term);
      if (document.querySelector(".quiz-options")) {
        const options = [...document.querySelectorAll<HTMLButtonElement>(".quiz-option")];
        await click(options.find((option) => (option.textContent === cards[term]) !== answerWrong)!);
      } else {
        await type(screen.getByLabelText("Your answer"), answerWrong ? "no idea" : term.toLowerCase());
        await click(button("Check"));
      }
      expect(document.querySelector(".quiz-feedback")!.textContent).toMatch(answerWrong ? /Not quite/ : /Correct!/);
      await click(button(/Next question|See my score/));
    }
  }

  // Each term and its definition, the way the app made the cards.
  const CARDS = Object.fromEntries(extractFlashcards(NOTES).map((card) => [card.term, card.definition]));

  it("scores a perfect quiz", async () => {
    await openStudyTab();
    await makeDeck(NOTES, "Bio");
    await click(within(deckRow("Bio")).getByRole("button", { name: "Quiz" }));
    expect(screen.getByText(/Question 1 of 3/)).toBeTruthy();
    await takeQuiz(CARDS);
    expect(document.querySelector(".quiz-score")!.textContent).toBe("3 / 3");
    expect(screen.getByText("Perfect score! 🎉")).toBeTruthy();
  });

  it("lists what was missed and studies just those", async () => {
    await openStudyTab();
    await makeDeck(NOTES, "Bio");
    await click(within(deckRow("Bio")).getByRole("button", { name: "Quiz" }));
    await takeQuiz(CARDS, ["Molarity"]);
    expect(document.querySelector(".quiz-score")!.textContent).toBe("2 / 3");
    expect(screen.getByText("You missed 1. Here they are:")).toBeTruthy();
    await click(button("Study the ones I missed"));
    expect(screen.getByText("Bio: missed in quiz")).toBeTruthy();
    expect(screen.getByText("Learned 0 of 1")).toBeTruthy();
  });
});

describe("deleting a deck", () => {
  it("can be undone right away, or restored from the Trash later", async () => {
    await openStudyTab();
    await makeDeck(NOTES, "Bio");
    await click(within(deckRow("Bio")).getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Deleted “Bio”.")).toBeTruthy();
    expect(screen.getByText("No decks yet. Paste some notes above to make your first one.")).toBeTruthy();
    await click(button("Undo"));
    expect(deckRow("Bio")).toBeTruthy();

    await click(within(deckRow("Bio")).getByRole("button", { name: "Delete" }));
    await click(button(/More/));
    await click(screen.getByRole("menuitem", { name: /Backup/ }));
    await click(button(/Open Trash/));
    const trash = document.querySelector(".trash-panel") as HTMLElement;
    expect(trash.textContent).toContain("Bio");
    await click(within(trash).getAllByRole("button", { name: /Restore/ })[0]);
    expect(deckRow("Bio")).toBeTruthy();
  });
});

describe("sticky notes", () => {
  it("turns a note's definitions into flashcards, and keeps the note after reopening", async () => {
    await openStudyTab();
    await click(screen.getByRole("tab", { name: "Notes" }));
    await click(button("+ New note"));
    const text = screen.getAllByLabelText(/note text$/)[0];
    await type(text, "Osmosis: water moving across a membrane\nRemember the lab on Friday");
    await click(screen.getAllByRole("button", { name: "Make flashcards from this note" })[0]);
    expect(document.querySelector(".notes-notice")!.textContent).toMatch(/Added 1 card to “.+” · skipped 1 line of plain notes\./);

    await click(screen.getByRole("tab", { name: "Flashcards" }));
    expect(document.querySelectorAll(".deck")).toHaveLength(1);

    cleanup();
    await openStudyTab();
    await click(screen.getByRole("tab", { name: "Notes" }));
    expect((screen.getAllByLabelText(/note text$/)[0] as HTMLTextAreaElement).value).toContain("Remember the lab on Friday");
  });

  it("deletes a note with Undo, and the class filters count notes", async () => {
    await openStudyTab();
    await click(screen.getByRole("tab", { name: "Notes" }));
    await click(button("+ New note"));
    await type(screen.getAllByLabelText(/note text$/)[0], "Bring goggles");
    const filters = () => screen.getByRole("tablist", { name: "Show notes for" }).textContent;
    expect(filters()).toContain("All 1");
    await click(screen.getAllByRole("button", { name: "Delete note" })[0]);
    expect(filters()).toContain("All 0");
    await click(button("Undo"));
    expect(filters()).toContain("All 1");
  });
});
