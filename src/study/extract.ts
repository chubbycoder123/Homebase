// Finds term/definition pairs in pasted notes using common patterns, with no AI:
//   "Term: definition", "Term - definition" (also –, —, =),
//   "Term is a/an/the/something …", "Term means …", "Term refers to …", "Term is defined as …".
// Plain notes that only look like definitions (headings like "Lecture 12 - review", schedules
// like "Office hours: 10:30", links) are skipped.

import type { Flashcard } from "./decks";

const MAX_TERM_WORDS = 6;
const MAX_TERM_CHARACTERS = 60;

// Sentences starting with these aren't definitions ("It is a good idea…").
const NOT_TERMS = new Set([
  "it", "this", "that", "these", "those", "there", "here", "he", "she", "they", "we", "i", "you",
  "which", "what", "who", "one", "today", "everything", "something", "nothing", "note", "example", "answer",
]);

// Labels that start plain notes rather than terms ("Week 3: …", "Due: Friday", "Exam 2 - …").
const NOTE_LABEL = /^(lecture|lec|chapter|ch|week|day|unit|section|class|notes?|labs?|homework|hw|readings?|todo|to-do|reminders?|due|deadlines?|quiz|quizzes|exams?|midterms?|final|office hours?|room|location|time|date|website|links?|email|zoom|tips?|questions?|q|today|tomorrow|tonight|remember)\b/i;

const SEPARATOR = /^(.+?)\s*(?::|\s[-–—=]\s|\s?[–—]\s?)\s*(.+)$/;
const DEFINING_PHRASE = /^(.+?)\s+(?:is defined as|are defined as|refers to|refer to|means|is an?|is the|is something|is someone|is when|is where|is any|is one of|are the|are)\s+(.+)$/i;

function stripListMarker(line: string): string {
  return line.replace(/^\s*(?:[-*•▪◦]|\d+[.)]|[a-z][.)])\s+/i, "").trim();
}

function looksLikeTerm(term: string): boolean {
  const words = term.split(/\s+/);
  return (
    term.length > 0 &&
    term.length <= MAX_TERM_CHARACTERS &&
    words.length <= MAX_TERM_WORDS &&
    !NOT_TERMS.has(words[0].toLowerCase()) &&
    !NOTE_LABEL.test(term) &&
    !/https?$|^\d+$/.test(term) && // skips "http://…" and times like "10:30"
    /[a-z]/i.test(term)
  );
}

function cleanDefinition(definition: string): string {
  const trimmed = definition.trim().replace(/\s+/g, " ");
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

// "A calorimeter" becomes "Calorimeter".
function cleanTerm(term: string): string {
  const withoutArticle = term
    .replace(/^["'“*_]+|["'”*_]+$/g, "")
    .trim()
    .replace(/^(?:a|an|the)\s+(?=\S)/i, "");
  return withoutArticle.charAt(0).toUpperCase() + withoutArticle.slice(1);
}

function matchLine(line: string): Flashcard[] {
  const separated = SEPARATOR.exec(line);
  if (separated) {
    const term = cleanTerm(separated[1]);
    if (looksLikeTerm(term) && separated[2].trim().length > 1 && !/^https?:\/\//i.test(separated[2].trim())) {
      return [{ term, definition: cleanDefinition(separated[2]) }];
    }
  }
  // "is a / means / refers to" definitions can sit anywhere in a paragraph, so check each sentence.
  const cards: Flashcard[] = [];
  for (const sentence of line.split(/(?<=[.!?])\s+/)) {
    const defined = DEFINING_PHRASE.exec(sentence.trim());
    if (defined) {
      const term = cleanTerm(defined[1]);
      const phrase = sentence.trim().slice(defined[1].length).trim();
      if (looksLikeTerm(term)) {
        // Keep the article ("A molecule…", "The amount…") but drop "is"/"means"/"refers to".
        const definition = phrase.replace(/^(?:is defined as|are defined as|refers to|refer to|means|is|are)\s+/i, "");
        cards.push({ term, definition: cleanDefinition(definition) });
      }
    }
  }
  return cards;
}

export function extractFlashcards(notes: string): Flashcard[] {
  const cards: Flashcard[] = [];
  const seen = new Set<string>();
  for (const rawLine of notes.split(/\r?\n/)) {
    const line = stripListMarker(rawLine);
    if (!line) continue;
    for (const card of matchLine(line)) {
      if (!seen.has(card.term.toLowerCase())) {
        seen.add(card.term.toLowerCase());
        cards.push(card);
      }
    }
  }
  return cards;
}
