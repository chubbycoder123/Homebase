import { useState } from "react";
import type { FormEvent } from "react";
import type { ClassKind, ClassTime } from "./schedule/schedule";
import { CLASS_KINDS, classProblem, daysLabel, defaultEndsOn, formatTime, MAX_COURSE_LENGTH, MAX_ROOM_LENGTH, WEEKDAYS } from "./schedule/schedule";
import { moveToTrash, takeOutOfTrash } from "./trash/bin";

interface ScheduleViewProps {
  classTimes: ClassTime[];
  onChange: (classTimes: ClassTime[]) => void;
  // Class names to suggest (from assignments).
  courses: string[];
  colorOf: (course: string) => string | undefined;
}

const endsFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

// The weekly class schedule: add, edit, and delete class times.
export default function ScheduleView({ classTimes, onChange, courses, colorOf }: ScheduleViewProps) {
  // "new" while adding, a class time's id while editing it, or null.
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; undo?: { previous: ClassTime[]; id: string } } | null>(null);
  const sorted = [...classTimes].sort((a, b) => a.course.localeCompare(b.course) || a.start.localeCompare(b.start));
  const suggestions = [...new Set([...courses, ...classTimes.map((time) => time.course)])].filter(Boolean).sort();

  function save(time: ClassTime) {
    const exists = classTimes.some((other) => other.id === time.id);
    onChange(exists ? classTimes.map((other) => (other.id === time.id ? time : other)) : [...classTimes, time]);
    setNotice({ message: exists ? `Updated ${time.course} ${time.kind}.` : `Added ${time.course} ${time.kind}.` });
    setEditing(null);
  }

  function remove(time: ClassTime) {
    moveToTrash({ kind: "class", id: time.id, label: `${time.course} ${time.kind}`, course: time.course, index: classTimes.indexOf(time), data: time });
    setNotice({ message: `Deleted ${time.course} ${time.kind}.`, undo: { previous: classTimes, id: time.id } });
    onChange(classTimes.filter((other) => other.id !== time.id));
    if (editing === time.id) setEditing(null);
  }

  const editingTime = editing && editing !== "new" ? classTimes.find((time) => time.id === editing) : undefined;

  return (
    <section className="section class-schedule" id="class-schedule">
      <div className="section-header">
        <h2>
          🗓️ Class schedule <span className="count">{classTimes.length}</span>
        </h2>
        <button type="button" className={editing === "new" ? "secondary small" : "small"} onClick={() => setEditing(editing === "new" ? null : "new")} aria-expanded={editing === "new"}>
          {editing === "new" ? "Cancel" : "+ Add class time"}
        </button>
      </div>

      {editing === "new" && <ClassTimeForm key="new" suggestions={suggestions} onSave={save} onCancel={() => setEditing(null)} />}

      {notice && (
        <p className="daily-undo" role="status">
          {notice.message}{" "}
          {notice.undo && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                onChange(notice.undo!.previous);
                takeOutOfTrash("class", notice.undo!.id);
                setNotice(null);
              }}
            >
              Undo
            </button>
          )}
        </p>
      )}

      {classTimes.length === 0 && editing !== "new" ? (
        <p className="status">Add your lectures, labs, and discussions once. Today shows each day's classes, and the Week calendar shows the whole week.</p>
      ) : (
        <ul className="class-list">
          {sorted.map((time) =>
            editingTime?.id === time.id ? (
              <li key={time.id} className="class-editing">
                <ClassTimeForm key={time.id} initial={time} suggestions={suggestions} onSave={save} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={time.id} data-search-id={`class:${time.id}`} className={colorOf(time.course) ?? undefined}>
                <span className="class-text">
                  <span className="title">
                    {time.course} {time.kind}
                  </span>
                  <span className="meta">
                    <span>{daysLabel(time.days)}</span>
                    <span>
                      {formatTime(time.start)}–{formatTime(time.end)}
                    </span>
                    {time.room && <span>{time.room}</span>}
                    {time.endsOn && <span>until {endsFormat.format(new Date(`${time.endsOn}T00:00`))}</span>}
                  </span>
                </span>
                <span className="class-actions">
                  <button type="button" className="secondary small" onClick={() => setEditing(time.id)} aria-label={`Edit ${time.course} ${time.kind}`}>
                    Edit
                  </button>
                  <button type="button" className="icon-button" onClick={() => remove(time)} aria-label={`Delete ${time.course} ${time.kind}`} title="Delete">
                    ×
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

interface ClassTimeFormProps {
  initial?: ClassTime;
  suggestions: string[];
  onSave: (time: ClassTime) => void;
  onCancel: () => void;
}

function ClassTimeForm({ initial, suggestions, onSave, onCancel }: ClassTimeFormProps) {
  const [course, setCourse] = useState(initial?.course ?? "");
  const [kind, setKind] = useState<ClassKind>(initial?.kind ?? "Lecture");
  const [days, setDays] = useState<number[]>(initial?.days ?? []);
  const [start, setStart] = useState(initial?.start ?? "");
  const [end, setEnd] = useState(initial?.end ?? "");
  const [room, setRoom] = useState(initial?.room ?? "");
  const [endsOn, setEndsOn] = useState(initial?.endsOn ?? defaultEndsOn(new Date()));
  const [error, setError] = useState("");

  function toggleDay(day: number) {
    setDays(days.includes(day) ? days.filter((other) => other !== day) : [...days, day]);
    setError("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const time = { course: course.trim(), kind, days, start, end, room: room.trim(), endsOn };
    const problem = classProblem(time, new Date());
    if (problem) {
      setError(problem);
      return;
    }
    onSave({ id: initial?.id ?? crypto.randomUUID(), ...time });
  }

  return (
    <form className="event-form class-form" onSubmit={submit} noValidate>
      <div className="event-form-row">
        <label className="event-field">
          <span>Class</span>
          <input
            type="text"
            list="schedule-classes"
            value={course}
            maxLength={MAX_COURSE_LENGTH}
            placeholder="e.g. CHEM 202"
            onChange={(event) => {
              setCourse(event.target.value);
              setError("");
            }}
            autoFocus
          />
          <datalist id="schedule-classes">
            {suggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <label className="event-field">
          <span>Type</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as ClassKind)}>
            {CLASS_KINDS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="day-picker">
        <legend>Days</legend>
        {WEEKDAYS.map(({ day, short }) => (
          <label key={day} className={days.includes(day) ? "day-chip chosen" : "day-chip"}>
            <input type="checkbox" checked={days.includes(day)} onChange={() => toggleDay(day)} />
            {short}
          </label>
        ))}
      </fieldset>
      <div className="event-form-row">
        <label className="event-field">
          <span>Starts</span>
          <input
            type="time"
            value={start}
            onChange={(event) => {
              setStart(event.target.value);
              setError("");
            }}
          />
        </label>
        <label className="event-field">
          <span>Ends</span>
          <input
            type="time"
            value={end}
            onChange={(event) => {
              setEnd(event.target.value);
              setError("");
            }}
          />
        </label>
        <label className="event-field">
          <span>Room (optional)</span>
          <input type="text" value={room} maxLength={MAX_ROOM_LENGTH} placeholder="e.g. Noyes 100" onChange={(event) => setRoom(event.target.value)} />
        </label>
      </div>
      <div className="event-form-row">
        <label className="event-field">
          <span>Ends on (optional)</span>
          <input
            type="date"
            value={endsOn}
            onChange={(event) => {
              setEndsOn(event.target.value);
              setError("");
            }}
          />
        </label>
      </div>
      <p className="help">Filled in with an estimate of the last day of classes. Check it against the academic calendar, or clear it.</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="theme-footer">
        <button type="submit" className="small">
          {initial ? "Save changes" : "Add class time"}
        </button>
        {initial && (
          <button type="button" className="secondary small" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
