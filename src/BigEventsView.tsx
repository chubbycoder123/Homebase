import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { courseColorClasses } from "./courseColors";
import type { BigEvent, EventKind, SavedEvent } from "./events/bigEvents";
import { EVENT_KINDS, eventProblem, pastEventProblem, fromSaved, MAX_EVENT_TITLE_LENGTH, upcomingEvents } from "./events/bigEvents";
import type { EmailSummary } from "./email/classify";
import type { EmailExam } from "./events/fromEmail";
import { examsFromEmails } from "./events/fromEmail";
import { relativeDay } from "./format";
import type { StudyPlan } from "./study/plan";
import { dayKey, planDays } from "./study/plan";
import { loadHandledEmailExamIds, loadHiddenEventIds, loadSavedEvents, saveHandledEmailExamIds, saveHiddenEventIds, saveSavedEvents } from "./storage";
import { moveToTrash, restoredEvent, takeOutOfTrash, useTrashRestore } from "./trash/bin";
import { insertAt } from "./trash/trash";
import { useMinute, useSameEachMinute } from "./clock";

const SHOWN_AT_FIRST = 5;
const monthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

// "Tue, Oct 20 · 7:00 PM" for an exam suggested from email.
function suggestionWhen(exam: EmailExam): string {
  const { date } = fromSaved({ ...exam, kind: "exam" });
  const day = date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return exam.time ? `${day} · ${timeFormat.format(date)}` : day;
}

interface BigEventsViewProps {
  canvasEvents: BigEvent[];
  emails: EmailSummary[];
  courses: string[];
  // The events still coming up, for reminders.
  onUpcomingChange: (events: BigEvent[]) => void;
  studyPlans: StudyPlan[];
  onMakeStudyPlan: (event: BigEvent) => void;
  onRemoveStudyPlan: (plan: StudyPlan) => void;
}

// Keeps reminders and the Today line's next exam going while Big events is hidden in Simplify:
// the section isn't on screen then, so this works out the same upcoming events without it (an
// independent review found they stopped, 2026-11-11). Nothing can be edited here, so the saved
// events are read again each minute, which also picks up changes synced from another device.
export function UpcomingEventsWatcher({ canvasEvents, onUpcomingChange }: Pick<BigEventsViewProps, "canvasEvents" | "onUpcomingChange">) {
  const now = useMinute();
  const upcomingNow = useMemo(() => upcomingEvents([...canvasEvents, ...loadSavedEvents().map(fromSaved)], loadHiddenEventIds(), now), [canvasEvents, now]);
  const upcoming = useSameEachMinute(upcomingNow, [canvasEvents], upcomingNow.map((event) => `${event.id}@${event.date.getTime()}`).join(","));
  useEffect(() => {
    onUpcomingChange(upcoming);
  }, [upcoming, onUpcomingChange]);
  return null;
}

export default function BigEventsView({ canvasEvents, emails, courses, onUpcomingChange, studyPlans, onMakeStudyPlan, onRemoveStudyPlan }: BigEventsViewProps) {
  const [saved, setSaved] = useState(loadSavedEvents);
  const [hiddenIds, setHiddenIds] = useState(loadHiddenEventIds);
  const [handledExamIds, setHandledExamIds] = useState(loadHandledEmailExamIds);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // undoTrash is a deleted event, which leaves the Trash again if Undo is clicked.
  const [undo, setUndo] = useState<{ message: string; saved: SavedEvent[]; hiddenIds: Set<string>; undoTrash?: string } | null>(null);
  // Always the newest list, for restoring from the Trash.
  const latestSaved = useRef(saved);
  const now = useMinute();
  const colors = courseColorClasses(courses);

  // Rechecked each minute (an event that has passed drops off), but only a real change counts.
  const upcomingNow = useMemo(() => upcomingEvents([...canvasEvents, ...saved.map(fromSaved)], hiddenIds, now), [canvasEvents, saved, hiddenIds, now]);
  const upcoming = useSameEachMinute(upcomingNow, [canvasEvents, saved, hiddenIds], upcomingNow.map((event) => event.id).join(","));
  const shown = showAll ? upcoming : upcoming.slice(0, SHOWN_AT_FIRST);

  useEffect(() => {
    onUpcomingChange(upcoming);
  }, [upcoming, onUpcomingChange]);

  // Exam dates found in recent email that haven't been added or dismissed yet.
  const suggestions = useMemo(() => {
    const already = new Set(saved.map((event) => `${event.title.toLowerCase()}|${event.day}`));
    return examsFromEmails(emails, courses, new Date()).filter((exam) => !handledExamIds.has(exam.id) && !already.has(`${exam.title.toLowerCase()}|${exam.day}`));
  }, [emails, courses, handledExamIds, saved]);

  function handleSuggestion(exam: EmailExam, add: boolean) {
    if (add) {
      updateSaved([...saved, { id: crypto.randomUUID(), title: exam.title, day: exam.day, time: exam.time, kind: "exam", course: exam.course }]);
    }
    const next = new Set([...handledExamIds, exam.id]);
    setHandledExamIds(next);
    saveHandledEmailExamIds(next);
  }

  function updateSaved(next: SavedEvent[]) {
    latestSaved.current = next;
    setSaved(next);
    saveSavedEvents(next);
  }

  function updateHidden(next: Set<string>) {
    setHiddenIds(next);
    saveHiddenEventIds(next);
  }

  function remove(event: BigEvent) {
    // Canvas events are only hidden; events you added go to the Trash.
    const deleted = event.fromCanvas ? undefined : saved.find((s) => s.id === event.id);
    if (deleted) {
      moveToTrash({ kind: "event", id: deleted.id, label: deleted.title, course: deleted.course, index: saved.indexOf(deleted), data: deleted });
    }
    setUndo({ message: event.fromCanvas ? `Hid “${event.title}”.` : `Removed “${event.title}”.`, saved, hiddenIds, undoTrash: deleted?.id });
    if (event.fromCanvas) {
      updateHidden(new Set([...hiddenIds, event.id]));
    } else {
      updateSaved(saved.filter((s) => s.id !== event.id));
    }
  }

  function undoRemove() {
    if (undo) {
      updateSaved(undo.saved);
      updateHidden(undo.hiddenIds);
      if (undo.undoTrash) takeOutOfTrash("event", undo.undoTrash);
      setUndo(null);
    }
  }

  useTrashRestore("event", (item) => {
    const event = restoredEvent(item);
    if (event) updateSaved(insertAt(latestSaved.current, event, item.index));
  });

  return (
    <section className="section big-events" id="big-events">
      <div className="section-header">
        <h2>
          Big events <span className="count">{upcoming.length}</span>
        </h2>
        <button type="button" className={adding ? "secondary small" : "small"} onClick={() => setAdding(!adding)} aria-expanded={adding}>
          {adding ? "Cancel" : "+ Add event"}
        </button>
      </div>

      {adding && (
        <EventForm
          courses={courses}
          onAdd={(event) => {
            updateSaved([...saved, event]);
            setAdding(false);
            setUndo(null);
          }}
        />
      )}

      {suggestions.length > 0 && (
        <ul className="suggestions" aria-label="Exam dates found in your email">
          {suggestions.map((exam) => (
            <li key={exam.id}>
              <span className="suggestion-text">
                <strong>Found in your email:</strong> {exam.title}, {suggestionWhen(exam)}
                <span className="suggestion-source"> (from “{exam.emailSubject}”)</span>
              </span>
              <span className="suggestion-actions">
                <button type="button" className="small" onClick={() => handleSuggestion(exam, true)}>
                  Add
                </button>
                <button type="button" className="secondary small" onClick={() => handleSuggestion(exam, false)}>
                  Dismiss
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {undo && (
        <p className="daily-undo" role="status">
          {undo.message}{" "}
          <button type="button" className="link-button" onClick={undoRemove}>
            Undo
          </button>
        </p>
      )}

      {upcoming.length === 0 ? (
        !adding && <p className="status">No big events coming up. Add exams, career fairs, or club events with + Add event. Midterms and exams in your Canvas feed show up here on their own.</p>
      ) : (
        <ul className="event-list">
          {shown.map((event) => (
            <li key={event.id} data-search-id={`event:${event.id}`} className={`event kind-${event.kind} ${colors.get(event.course) ?? ""}`}>
              <div className="event-date" aria-hidden="true">
                <span className="event-month">{monthFormat.format(event.date)}</span>
                <span className="event-day">{event.date.getDate()}</span>
                <span className="event-weekday">{weekdayFormat.format(event.date)}</span>
              </div>
              <div className="event-text">
                <span className="title">{event.title}</span>
                <div className="meta">
                  <span className="event-kind">{EVENT_KINDS.find((kind) => kind.id === event.kind)?.label}</span>
                  {event.course && <span className="course">{event.course}</span>}
                  <span>
                    {event.date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
                    {event.hasTime && ` · ${timeFormat.format(event.date)}`}
                  </span>
                  {event.fromCanvas && <span className="from-canvas">from Canvas</span>}
                </div>
                {event.kind === "exam" && <ExamPlan event={event} plan={studyPlans.find((plan) => plan.eventId === event.id)} now={now} onMake={onMakeStudyPlan} onRemove={onRemoveStudyPlan} />}
              </div>
              <span className={`countdown ${relativeDay(event.date, now) === "today" ? "today" : ""}`}>{relativeDay(event.date, now)}</span>
              <button
                type="button"
                className="icon-button"
                onClick={() => remove(event)}
                aria-label={event.fromCanvas ? `Hide “${event.title}”` : `Remove “${event.title}”`}
                title={event.fromCanvas ? "Hide" : "Remove"}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {upcoming.length > SHOWN_AT_FIRST && (
        <button type="button" className="link-button show-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${upcoming.length} events`}
        </button>
      )}
    </section>
  );
}

function EventForm({ courses, onAdd }: { courses: string[]; onAdd: (event: SavedEvent) => void }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [kind, setKind] = useState<EventKind>("exam");
  const [course, setCourse] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = eventProblem(title, day, time) ?? pastEventProblem(day, new Date());
    if (problem) {
      setError(problem);
      return;
    }
    onAdd({ id: crypto.randomUUID(), title: title.trim(), day, time, kind, course });
  }

  return (
    <form className="event-form" onSubmit={submit} noValidate>
      <div className="event-form-row">
        <label className="event-field wide">
          <span>Name</span>
          <input
            type="text"
            value={title}
            maxLength={MAX_EVENT_TITLE_LENGTH + 20}
            placeholder="e.g. CHEM 202 Midterm 2, Career fair"
            onChange={(event) => {
              setTitle(event.target.value);
              setError("");
            }}
            autoFocus
          />
        </label>
      </div>
      <div className="event-form-row">
        <label className="event-field">
          <span>Date</span>
          <input
            type="date"
            value={day}
            onChange={(event) => {
              setDay(event.target.value);
              setError("");
            }}
          />
        </label>
        <label className="event-field">
          <span>Time (optional)</span>
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
        <label className="event-field">
          <span>Type</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as EventKind)}>
            {EVENT_KINDS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="event-field">
          <span>Class (optional)</span>
          <select value={course} onChange={(event) => setCourse(event.target.value)}>
            <option value="">None</option>
            {[...courses].sort().map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="small">
        Add event
      </button>
    </form>
  );
}

interface ExamPlanProps {
  event: BigEvent;
  plan: StudyPlan | undefined;
  now: Date;
  onMake: (event: BigEvent) => void;
  onRemove: (plan: StudyPlan) => void;
}

// The study plan line under an exam: a button to make one, or what the plan is.
function ExamPlan({ event, plan, now, onMake, onRemove }: ExamPlanProps) {
  if (!plan) {
    if (planDays(event.date, now).length === 0) return null;
    return (
      <button type="button" className="link-button event-plan" onClick={() => onMake(event)}>
        📚 Make a study plan
      </button>
    );
  }
  const today = dayKey(now);
  const left = plan.days.filter((day) => day >= today && !plan.doneDays.includes(day)).length;
  const decks = plan.deckNames.length === 0 ? "no flashcards for this class yet" : `${plan.cardCount} cards`;
  return (
    <p className="event-plan">
      📚 Study plan: {plan.days.length} sessions ({left} left, {decks}). They show up in Today.{" "}
      <button type="button" className="link-button" onClick={() => onMake(event)} title="Make the plan again with your current flashcards">
        Redo
      </button>{" "}
      ·{" "}
      <button type="button" className="link-button" onClick={() => onRemove(plan)}>
        Remove
      </button>
    </p>
  );
}
