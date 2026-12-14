import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { DailyList, DailyTask } from "./daily/daily";
import { addTask, dayKey, doneToday, MAX_TASK_LENGTH, moveTask, removeTask, taskProblem, toggleTask } from "./daily/daily";
import ReorderList from "./ReorderList";
import type { ClassTime } from "./schedule/schedule";
import { classesOn, formatTime, nowOrNextIndex } from "./schedule/schedule";
import type { StudyPlan } from "./study/plan";
import { sessionsOn, toggleSession } from "./study/plan";
import { loadDailyList, saveDailyList } from "./storage";
import { moveToTrash, restoredTask, takeOutOfTrash, useTrashRestore } from "./trash/bin";
import { insertAt } from "./trash/trash";

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });

// "Today" is checked every 30 seconds, so a list left open overnight resets at midnight.
function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setToday((previous) => (dayKey(previous) === dayKey(now) ? previous : now));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}

interface DailyListViewProps {
  // Exam study sessions planned for today appear above the daily tasks.
  studyPlans: StudyPlan[];
  onStudyPlansChange: (plans: StudyPlan[]) => void;
  // Today's classes appear first.
  classTimes: ClassTime[];
  colorOf: (course: string) => string | undefined;
  // Every change to the list, so the folded "Daily tasks" line stays current.
  onListChange: (list: DailyList) => void;
}

export default function DailyListView({ studyPlans, onStudyPlansChange, classTimes, colorOf, onListChange }: DailyListViewProps) {
  const [list, setList] = useState(loadDailyList);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  // The last task removed, for Undo: only that task goes back, so anything changed since stays.
  const [removed, setRemoved] = useState<{ task: DailyTask; index: number } | null>(null);
  // Always the newest list, for restoring from the Trash.
  const latestList = useRef(list);
  const today = useToday();
  const done = doneToday(list, today);

  function update(next: DailyList) {
    latestList.current = next;
    setList(next);
    saveDailyList(next);
    onListChange(next);
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const problem = taskProblem(draft, list);
    if (problem) {
      setError(problem);
      return;
    }
    update(addTask(list, draft, crypto.randomUUID()));
    setDraft("");
    setError("");
  }

  function remove(id: string, text: string) {
    const task = list.tasks.find((t) => t.id === id);
    if (!task) return;
    moveToTrash({ kind: "daily", id, label: text, course: "", index: list.tasks.indexOf(task), data: task });
    setRemoved({ task, index: list.tasks.indexOf(task) });
    update(removeTask(list, id));
  }

  useTrashRestore("daily", (item) => {
    const task = restoredTask(item);
    if (task) update({ ...latestList.current, tasks: insertAt(latestList.current.tasks, task, item.index) });
    // Back from the Trash, so its Undo has nothing left to do.
    setRemoved((last) => (last?.task.id === item.id ? null : last));
  });

  const sessions = sessionsOn(studyPlans, today);
  // Today's study-plan sessions count too, so "All done" waits for them (found by the fresh-eyes
  // test, 2026-11-13).
  const total = list.tasks.length + sessions.length;
  const doneCount = list.tasks.filter((task) => done.has(task.id)).length + sessions.filter((session) => session.done).length;

  return (
    <section className="section daily" id="daily">
      <div className="section-header">
        <h2>
          Today <span className="count">{dayFormat.format(today)}</span>
        </h2>
        {total > 0 && (
          <span className={doneCount === total ? "daily-progress all-done" : "daily-progress"}>
            {doneCount === total ? "All done today!" : `${doneCount} of ${total} done`}
          </span>
        )}
      </div>

      <div className="daily-card">
        <TodaysClasses classTimes={classTimes} colorOf={colorOf} />
        {sessions.length > 0 && (
          <ul className="study-sessions" aria-label="Study plan for today">
            {sessions.map(({ plan, text, done: sessionDone }) => (
              <li key={plan.id} className={sessionDone ? "done" : undefined}>
                <label>
                  <input
                    type="checkbox"
                    checked={sessionDone}
                    onChange={() => onStudyPlansChange(studyPlans.map((other) => (other.id === plan.id ? toggleSession(plan, today) : other)))}
                  />
                  <span className="study-session-tag">📚 Study plan</span>
                  <span className="title">{text}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {list.tasks.length === 0 ? (
          <p className="status">Add things you do every day, like reviewing notes or going to the gym. They come back unchecked each morning.</p>
        ) : (
          <ReorderList
            items={list.tasks}
            keyOf={(task) => task.id}
            nameOf={(task) => task.text}
            onMove={(task, toIndex) => update(moveTask(list, task.id, toIndex))}
            className="daily-tasks"
            itemClassName={(task) => (done.has(task.id) ? "done" : "")}
            renderItem={(task) => (
              <>
                <label data-search-id={`daily:${task.id}`}>
                  <input type="checkbox" checked={done.has(task.id)} onChange={() => update(toggleTask(list, task.id, today))} />
                  <span className="title">{task.text}</span>
                </label>
                <button type="button" className="icon-button" onClick={() => remove(task.id, task.text)} aria-label={`Remove “${task.text}” from your daily list`}>
                  ×
                </button>
              </>
            )}
          />
        )}

        {removed && (
          <p className="daily-undo" role="status">
            Removed “{removed.task.text}”.{" "}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                const current = latestList.current;
                if (!current.tasks.some((t) => t.id === removed.task.id)) update({ ...current, tasks: insertAt(current.tasks, removed.task, removed.index) });
                takeOutOfTrash("daily", removed.task.id);
                setRemoved(null);
              }}
            >
              Undo
            </button>
          </p>
        )}

        <form className="daily-add" onSubmit={add} noValidate>
          <label htmlFor="daily-task" className="visually-hidden">
            New daily task
          </label>
          <input
            id="daily-task"
            type="text"
            placeholder="Add a task that repeats every day"
            value={draft}
            maxLength={MAX_TASK_LENGTH + 20}
            onChange={(event) => {
              setDraft(event.target.value);
              setError("");
            }}
            aria-invalid={error !== ""}
            aria-describedby={error ? "daily-task-error" : undefined}
          />
          <button type="submit" className="small">
            Add
          </button>
        </form>
        {error && (
          <p id="daily-task-error" className="field-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

// Today's classes in time order, with the one happening now (or next) highlighted. Checked every
// minute so the highlight moves along during the day.
function TodaysClasses({ classTimes, colorOf }: { classTimes: ClassTime[]; colorOf: (course: string) => string | undefined }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const today = classesOn(classTimes, now);
  if (today.length === 0) return null;
  const highlight = nowOrNextIndex(today, now);
  const minute = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return (
    <ul className="todays-classes" aria-label="Today's classes">
      {today.map((time, index) => {
        const happening = index === highlight && time.start <= minute;
        return (
          <li key={time.id} className={[colorOf(time.course) ?? "", index === highlight ? "highlight" : "", time.end <= minute ? "over" : ""].join(" ").trim() || undefined}>
            <span className="class-time">{formatTime(time.start)}</span>
            <span className="title">
              {time.course} {time.kind}
            </span>
            {time.room && <span className="class-room">· {time.room}</span>}
            {index === highlight && <span className="class-badge">{happening ? "Now" : "Next"}</span>}
          </li>
        );
      })}
    </ul>
  );
}
