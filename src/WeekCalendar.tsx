import { useMemo, useState } from "react";
import type { Assignment } from "./assignments";
import { weekDays, weekLabel, weekStart } from "./calendar/week";
import type { Estimates } from "./estimates";
import { BUSY_DAY_MINUTES, formatMinutes } from "./estimates";
import type { BigEvent } from "./events/bigEvents";
import { EVENT_KINDS } from "./events/bigEvents";
import type { Snoozes } from "./snooze";
import type { ClassTime } from "./schedule/schedule";
import { classesOn, formatTime } from "./schedule/schedule";

interface WeekCalendarProps {
  assignments: Assignment[];
  events: BigEvent[];
  classTimes: ClassTime[];
  doneIds: Set<string>;
  snoozes: Snoozes;
  estimates: Estimates;
  now: Date;
  onToggle: (assignment: Assignment) => void;
  colorOf: (course: string) => string | undefined;
}

const dayName = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

// Monday-to-Sunday columns of assignments and big events, with arrows for other weeks.
export default function WeekCalendar({ assignments, events, classTimes, doneIds, snoozes, estimates, now, onToggle, colorOf }: WeekCalendarProps) {
  const [offset, setOffset] = useState(0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const start = useMemo(() => weekStart(new Date(today), offset), [today, offset]);
  const days = useMemo(() => weekDays(start, assignments, events), [start, assignments, events]);

  return (
    <section className="section week-calendar" aria-label="Week calendar">
      <div className="week-nav">
        <button type="button" className="secondary small" onClick={() => setOffset(offset - 1)} aria-label="Previous week">
          ←
        </button>
        <h2>{offset === 0 ? "This week" : offset === 1 ? "Next week" : offset === -1 ? "Last week" : weekLabel(start)}</h2>
        <span className="week-range">{offset === 0 || Math.abs(offset) === 1 ? weekLabel(start) : ""}</span>
        <button type="button" className="secondary small" onClick={() => setOffset(offset + 1)} aria-label="Next week">
          →
        </button>
        {offset !== 0 && (
          <button type="button" className="link-button" onClick={() => setOffset(0)}>
            Back to this week
          </button>
        )}
      </div>
      <ol className="week-grid">
        {days.map(({ day, assignments: due, events: happening }) => {
          const minutes = due.filter((a) => !doneIds.has(a.id)).reduce((sum, a) => sum + (estimates[a.id] ?? 0), 0);
          const isToday = day.getTime() === today;
          const classes = classesOn(classTimes, day);
          const empty = due.length === 0 && happening.length === 0 && classes.length === 0;
          // Classes and assignments together, by time of day.
          const timeOf = (date: Date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
          const rows = [
            ...classes.map((classTime) => ({ at: classTime.start, classTime, assignment: undefined })),
            ...due.map((assignment) => ({ at: timeOf(assignment.due), classTime: undefined, assignment })),
          ].sort((a, b) => a.at.localeCompare(b.at));
          return (
            <li key={day.getTime()} className={["week-day", isToday ? "today" : "", day.getTime() < today ? "past" : "", empty ? "empty" : ""].join(" ").trim()}>
              <div className="week-day-header">
                <span className="week-day-name">{isToday ? "Today" : dayName.format(day)}</span>
                <span className="week-day-date">{day.getDate()}</span>
                {minutes > 0 && <span className={minutes > BUSY_DAY_MINUTES ? "week-day-load busy" : "week-day-load"}>{formatMinutes(minutes)}</span>}
              </div>
              {happening.map((event) => (
                <div key={event.id} className={`week-event ${event.kind} ${colorOf(event.course) ?? ""}`}>
                  <span className="week-event-kind">{EVENT_KINDS.find((kind) => kind.id === event.kind)?.label}</span>
                  <span className="week-item-title">{event.title}</span>
                  {event.hasTime && <span className="week-item-time">{time.format(event.date)}</span>}
                </div>
              ))}
              {rows.map(({ classTime, assignment }) => {
                if (classTime) {
                  return (
                    <div key={classTime.id} className={`week-class ${colorOf(classTime.course) ?? ""}`}>
                      <span className="week-item-title">
                        {classTime.course} {classTime.kind}
                      </span>
                      <span className="week-item-time">
                        {formatTime(classTime.start)}
                        {classTime.room && ` · ${classTime.room}`}
                      </span>
                    </div>
                  );
                }
                if (!assignment) return null;
                const done = doneIds.has(assignment.id);
                const snoozed = !done && (snoozes[assignment.id] ?? 0) > now.getTime();
                return (
                  <label key={assignment.id} className={["week-item", colorOf(assignment.course) ?? "", done ? "done" : "", snoozed ? "snoozed" : ""].join(" ").trim()}>
                    <input type="checkbox" checked={done} onChange={() => onToggle(assignment)} />
                    <span className="week-item-text">
                      <span className="week-item-title">
                        {snoozed && <span title="Snoozed">💤 </span>}
                        {assignment.title}
                      </span>
                      <span className="week-item-time">
                        {assignment.course}
                        {!assignment.allDay && ` · ${time.format(assignment.due)}`}
                      </span>
                    </span>
                  </label>
                );
              })}
              {empty && <span className="week-day-free">Free</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
