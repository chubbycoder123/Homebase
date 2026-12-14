import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Deck, Flashcard } from "./study/decks";
import { isTypedAnswerCorrect, makeQuiz, scorePercent } from "./study/quiz";

interface QuizViewProps {
  deck: Deck;
  onStudyMissed: (missed: Flashcard[]) => void;
  onExit: () => void;
}

type Answer = { correct: boolean; given: string };

export default function QuizView({ deck, onStudyMissed, onExit }: QuizViewProps) {
  // A new quiz each time the key changes ("Quiz again").
  const [attempt, setAttempt] = useState(0);
  const questions = useMemo(() => makeQuiz(deck), [deck, attempt]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [typed, setTyped] = useState("");

  const question = questions[index];
  const answered = answers.length > index;
  const otherTerms = deck.cards.map((card) => card.term);

  function answer(given: string, correct: boolean) {
    setAnswers([...answers, { given, correct }]);
  }

  function submitTyped(event: FormEvent) {
    event.preventDefault();
    if (!typed.trim() || answered || question.kind !== "typed") return;
    answer(typed.trim(), isTypedAnswerCorrect(typed, question.card.term, otherTerms.filter((term) => term !== question.card.term)));
  }

  function next() {
    setIndex(index + 1);
    setTyped("");
  }

  function restart() {
    setAttempt(attempt + 1);
    setIndex(0);
    setAnswers([]);
    setTyped("");
  }

  const header = (
    <header className="header">
      <h2 className="view-title">Quiz: {deck.name}</h2>
      <button type="button" className="secondary" onClick={onExit}>
        Back to decks
      </button>
    </header>
  );

  if (index >= questions.length) {
    const correct = answers.filter((a) => a.correct).length;
    const missed = questions.filter((_, i) => !answers[i]?.correct).map((q) => q.card);
    return (
      <div>
        {header}
        <div className="quiz-card quiz-result">
          <p className="quiz-score">
            {correct} / {questions.length}
          </p>
          <p className="quiz-percent">{scorePercent(correct, questions.length)}%</p>
          <p className="status">{missed.length === 0 ? "Perfect score! 🎉" : `You missed ${missed.length}. Here they are:`}</p>
        </div>
        {missed.length > 0 && (
          <ul className="preview-list">
            {missed.map((card) => (
              <li key={card.term}>
                <div>
                  <strong>{card.term}</strong>
                  <p>{card.definition}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="timer-controls">
          {missed.length > 0 && (
            <button type="button" onClick={() => onStudyMissed(missed)}>
              Study the ones I missed
            </button>
          )}
          <button type="button" className="secondary" onClick={restart}>
            Quiz again
          </button>
        </div>
      </div>
    );
  }

  const result = answered ? answers[index] : null;

  return (
    <div>
      {header}
      <p className="status">
        Question {index + 1} of {questions.length} · {answers.filter((a) => a.correct).length} correct so far
      </p>

      <div className="quiz-card">
        {question.kind === "choice" ? (
          <>
            <p className="flashcard-side">Pick the definition of</p>
            <p className="quiz-prompt">{question.card.term}</p>
            <div className="quiz-options">
              {question.options.map((option) => {
                const isRight = option === question.card.definition;
                const state = !answered ? "" : isRight ? "right" : result?.given === option ? "wrong" : "faded";
                return (
                  <button key={option} type="button" className={`quiz-option ${state}`} disabled={answered} onClick={() => answer(option, isRight)}>
                    {option}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <p className="flashcard-side">Type the term for</p>
            <p className="quiz-prompt definition">{question.card.definition}</p>
            <form className="daily-add quiz-typed" onSubmit={submitTyped}>
              <label htmlFor="quiz-answer" className="visually-hidden">
                Your answer
              </label>
              <input id="quiz-answer" type="text" value={typed} onChange={(event) => setTyped(event.target.value)} disabled={answered} autoFocus autoComplete="off" />
              <button type="submit" className="small" disabled={answered || !typed.trim()}>
                Check
              </button>
            </form>
          </>
        )}

        {result && (
          <p className={`quiz-feedback ${result.correct ? "right" : "wrong"}`} role="status">
            {result.correct
              ? question.kind === "typed" && result.given.toLowerCase() !== question.card.term.toLowerCase()
                ? `Correct! (It's spelled “${question.card.term}”.)`
                : "Correct!"
              : `Not quite. The answer is: ${question.kind === "typed" ? question.card.term : question.card.definition}`}
          </p>
        )}
      </div>

      {answered && (
        <div className="timer-controls">
          <button type="button" className="big" onClick={next} autoFocus>
            {index + 1 === questions.length ? "See my score" : "Next question"}
          </button>
        </div>
      )}
    </div>
  );
}
