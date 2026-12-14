import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { AssignmentGroups } from "./assignments";
import type { Phase, TimerSettings } from "./focus/timer";
import { formatClock, nextPhase, PHASE_LABELS, phaseLengthMs, sanitizeSettings, SETTING_LIMITS } from "./focus/timer";
import { courseColorClasses } from "./courseColors";
import { formatDateTime } from "./format";
import Fold from "./layout/Fold";
import { blockedSummary, statsSummary } from "./layout/foldSummaries";
import type { SectionOrder } from "./layout/tabs";
import BlockedSitesCard from "./BlockedSitesCard";
import type { BlockingSettings, FocusState } from "./focus/blocking";
import { APP_MESSAGE_SOURCE, cleanSites, EXTENSION_MESSAGE_SOURCE } from "./focus/blocking";
import { isGuest } from "./guest";
import { loadBlocking, loadCustomTask, loadFocusSessions, loadTimerSettings, saveBlocking, saveCustomTask, saveFocusSessions, saveTimerSettings } from "./storage";
import type { FocusSession } from "./focus/stats";
import { focusStats, recordSession } from "./focus/stats";
import { formatMinutes } from "./estimates";
import type { Step, StepLists } from "./steps/steps";
import { nextStep, stepProgress, toggleStep } from "./steps/steps";
import { AllStepsDone } from "./StepsChecklist";
import { useSyncHold } from "./sync/hold";
import { useMinute } from "./clock";
import { useExtensionStatus } from "./focus/extensionStatus";

type Status = "idle" | "running" | "paused";

// The "working on" choice that shows a text box for typing your own task.
const CUSTOM_TASK = "custom";
const MAX_CUSTOM_TASK_LENGTH = 100;

const TODO_SECTIONS: { key: "overdue" | "nextSevenDays" | "later"; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "nextSevenDays", label: "Due in the next 7 days" },
  { key: "later", label: "Later" },
];

const PAGE_TITLE = "Homebase";

const PRESETS: { label: string; focusMinutes: number; shortBreakMinutes: number; longBreakMinutes: number }[] = [
  { label: "25 / 5", focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 },
  { label: "50 / 10", focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20 },
  { label: "90 / 20", focusMinutes: 90, shortBreakMinutes: 20, longBreakMinutes: 30 },
];

// Three short beeps made with the Web Audio API, so no sound file is needed.
function playChime() {
  try {
    const audio = new AudioContext();
    [0, 0.25, 0.5].forEach((offset) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.2, audio.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + offset + 0.2);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(audio.currentTime + offset);
      oscillator.stop(audio.currentTime + offset + 0.2);
    });
  } catch {
    // Some browsers block audio; the on-screen change and notification still happen.
  }
}

function notify(message: string) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Focus timer", { body: message });
  }
}

interface FocusViewProps {
  todo: AssignmentGroups;
  courses: string[];
  sectionOrder: SectionOrder["focus"];
  // Steps of the assignment being worked on: the next one shows under the timer.
  stepLists: StepLists;
  onStepsChange: (assignmentId: string, steps: Step[]) => void;
  onMarkDone: (assignmentId: string) => void;
}

export default function FocusView({ todo, courses, sectionOrder, stepLists, onStepsChange, onMarkDone }: FocusViewProps) {
  const [settings, setSettings] = useState(loadTimerSettings);
  const [phase, setPhase] = useState<Phase>("focus");
  const [status, setStatus] = useState<Status>("idle");
  // A timer lives only here, so changes from the other device wait until it's done (sync/hold.ts).
  useSyncHold("focus timer", status !== "idle");
  const [remainingMs, setRemainingMs] = useState(() => phaseLengthMs("focus", settings));
  const [completedFocus, setCompletedFocus] = useState(0);
  const [workingOnId, setWorkingOnId] = useState("");
  const [customTask, setCustomTask] = useState(loadCustomTask);
  const [focusSessions, setFocusSessions] = useState(loadFocusSessions);
  const typingTask = workingOnId === CUSTOM_TASK;
  const endTimeRef = useRef(Infinity);
  // The second the clock shows while running, so ticks within the same second change nothing.
  const shownSecondRef = useRef(0);
  const [blocking, setBlocking] = useState(loadBlocking);
  const extension = useExtensionStatus();
  const extensionReady = extension.kind === "current" || extension.kind === "outdated";

  // Finished assignments drop out of the list, so a finished one stops being "working on" too.
  const workingOn = TODO_SECTIONS.flatMap(({ key }) => todo[key]).find((a) => a.id === workingOnId);

  const finishPhase = useCallback(() => {
    const completed = phase === "focus" ? completedFocus + 1 : completedFocus;
    const upcoming = nextPhase(phase, completed, settings);
    const length = phaseLengthMs(upcoming, settings);
    const message = phase === "focus" ? `Focus session done! Time for a ${PHASE_LABELS[upcoming].toLowerCase()}.` : "Break's over. Ready to focus?";
    if (settings.sound) playChime();
    if (settings.notifications) notify(message);

    if (phase === "focus") {
      const next = recordSession(focusSessions, { endedAt: Date.now(), minutes: settings.focusMinutes, course: workingOn?.course ?? "" });
      setFocusSessions(next);
      saveFocusSessions(next);
    }
    setCompletedFocus(completed);
    setPhase(upcoming);
    setRemainingMs(length);
    if (settings.autoStartNext) {
      endTimeRef.current = Date.now() + length;
      setStatus("running");
    } else {
      endTimeRef.current = Infinity;
      setStatus("idle");
    }
  }, [phase, completedFocus, settings, focusSessions, workingOn]);

  // The countdown is based on the end time, not on counting ticks, so it stays accurate
  // even when the browser slows down timers in background tabs.
  useEffect(() => {
    if (status !== "running") {
      return;
    }
    const timer = window.setInterval(() => {
      // A tick can still fire just after the timer was paused or finished, before this effect is cleaned up.
      if (!Number.isFinite(endTimeRef.current)) {
        return;
      }
      const left = endTimeRef.current - Date.now();
      if (left <= 0) {
        finishPhase();
      } else {
        // The clock shows whole seconds, so the tab only redraws when the second changes.
        const second = Math.ceil(left / 1000);
        if (second !== shownSecondRef.current) {
          shownSecondRef.current = second;
          setRemainingMs(left);
        }
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [status, finishPhase]);

  useEffect(() => {
    document.title = status === "idle" ? PAGE_TITLE : `${formatClock(remainingMs)} · ${PHASE_LABELS[phase]}`;
  }, [status, remainingMs, phase]);

  useEffect(() => () => void (document.title = PAGE_TITLE), []);

  // The latest block list, for the message listener below.
  const blockingRef = useRef(blocking);
  blockingRef.current = blocking;

  function updateBlocking(next: BlockingSettings) {
    setBlocking(next);
    saveBlocking(next);
  }

  // A guest never talks to the extension: its block list and blocking belong to the owner.
  function sendSitesToExtension(settings: BlockingSettings) {
    if (isGuest()) return;
    window.postMessage({ source: APP_MESSAGE_SOURCE, type: "sites", sites: settings.sites, updatedAt: settings.updatedAt }, window.location.origin);
  }

  // Edits made in the app; the extension's pop-up gets them too.
  function changeBlocking(changes: Partial<Pick<BlockingSettings, "enabled" | "sites">>) {
    const next = { ...blocking, ...changes, updatedAt: changes.sites ? Date.now() : blocking.updatedAt };
    updateBlocking(next);
    if (changes.sites) {
      sendSitesToExtension(next);
    }
  }

  // The extension says hello when the page loads (and whenever we ask), sharing its block list.
  // The app and the extension keep whichever list changed most recently.
  useEffect(() => {
    if (isGuest()) return;
    const listen = (event: MessageEvent) => {
      const data = event.data;
      if (event.source !== window || data?.source !== EXTENSION_MESSAGE_SOURCE) return;
      const current = blockingRef.current;
      const theirSites = cleanSites(data.sites);
      const theirTime = typeof data.updatedAt === "number" ? data.updatedAt : 0;
      if (data.type === "ready") {
        if (theirSites && theirTime > current.updatedAt) {
          updateBlocking({ ...current, sites: theirSites, updatedAt: theirTime });
        } else if (!theirSites || current.updatedAt > theirTime) {
          sendSitesToExtension(current);
        }
      } else if (data.type === "sites-changed" && theirSites && theirTime > current.updatedAt) {
        updateBlocking({ ...current, sites: theirSites, updatedAt: theirTime });
      }
    };
    window.addEventListener("message", listen);
    window.postMessage({ source: APP_MESSAGE_SOURCE, type: "ping" }, window.location.origin);
    return () => window.removeEventListener("message", listen);
  }, []);

  // Tells the extension to block sites only while a focus session is actually counting down.
  const blockingActive = blocking.enabled && blocking.sites.length > 0 && status === "running" && phase === "focus";
  useEffect(() => {
    if (isGuest()) return;
    const state: FocusState = { active: blockingActive, endsAt: Number.isFinite(endTimeRef.current) ? endTimeRef.current : 0, sites: blocking.sites };
    window.postMessage({ source: APP_MESSAGE_SOURCE, type: "focus", ...state }, window.location.origin);
  }, [blockingActive, blocking.sites, status, phase]);

  function start() {
    if (settings.notifications && "Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission();
    }
    endTimeRef.current = Date.now() + remainingMs;
    setStatus("running");
  }

  function pause() {
    setRemainingMs(Math.max(0, endTimeRef.current - Date.now()));
    endTimeRef.current = Infinity;
    setStatus("paused");
  }

  function reset() {
    endTimeRef.current = Infinity;
    setStatus("idle");
    setRemainingMs(phaseLengthMs(phase, settings));
  }

  // Skipping moves on without counting the session as completed.
  function skip() {
    const upcoming = nextPhase(phase, phase === "focus" ? completedFocus + 1 : completedFocus, settings);
    endTimeRef.current = Infinity;
    setStatus("idle");
    setPhase(upcoming);
    setRemainingMs(phaseLengthMs(upcoming, settings));
  }

  function updateSettings(changes: Partial<TimerSettings>) {
    const next = sanitizeSettings({ ...settings, ...changes });
    setSettings(next);
    saveTimerSettings(next);
    // New lengths apply right away if the timer hasn't started; otherwise from the next phase.
    if (status === "idle") {
      setRemainingMs(phaseLengthMs(phase, next));
    }
  }

  const roundNumber = (completedFocus % settings.roundsBeforeLongBreak) + 1;
  const upcoming = nextPhase(phase, completedFocus + (phase === "focus" ? 1 : 0), settings);
  const upcomingMinutes = phaseLengthMs(upcoming, settings) / 60_000;
  const hasTodo = TODO_SECTIONS.some(({ key }) => todo[key].length > 0);

  // Each part of the tab, shown in the order set in the Layout panel.
  const sections: Record<SectionOrder["focus"][number], ReactNode> = {
    task: (
      <div className="setup focus-task">
        <label htmlFor="working-on">What are you working on?</label>
        <select id="working-on" value={typingTask ? CUSTOM_TASK : workingOn ? workingOnId : ""} onChange={(event) => setWorkingOnId(event.target.value)}>
          <option value="">Nothing specific</option>
          <option value={CUSTOM_TASK}>Something else (type it in)…</option>
          {TODO_SECTIONS.map(({ key, label }) =>
            todo[key].length > 0 ? (
              <optgroup key={key} label={label}>
                {todo[key].map((assignment) => (
                  <option key={assignment.id} value={assignment.id}>
                    {assignment.course ? `${assignment.course} · ` : ""}
                    {assignment.title} (due {formatDateTime(assignment.due, true)})
                  </option>
                ))}
              </optgroup>
            ) : null,
          )}
        </select>
        {typingTask && (
          <>
            <label htmlFor="custom-task" className="visually-hidden">
              Type what you're working on
            </label>
            <input
              id="custom-task"
              type="text"
              placeholder="e.g. Studying for the CHEM 202 midterm"
              value={customTask}
              maxLength={MAX_CUSTOM_TASK_LENGTH}
              onChange={(event) => {
                setCustomTask(event.target.value);
                saveCustomTask(event.target.value);
              }}
              autoFocus
            />
          </>
        )}
        {!hasTodo && <p className="help">Your unfinished assignments show up here once your Canvas feed loads on the Assignments tab.</p>}
      </div>
    ),
    timer: (
      <div className={`timer ${phase}`}>
        <span className={`phase-pill ${phase}`}>
          {PHASE_LABELS[phase]}
          {phase === "focus" && ` · Round ${roundNumber} of ${settings.roundsBeforeLongBreak}`}
        </span>
        <p className="timer-clock" aria-live="off">
          {formatClock(remainingMs)}
        </p>
        {workingOn && phase === "focus" && (
          <p className="timer-task">
            {workingOn.course && <span className={`course ${courseColorClasses(courses).get(workingOn.course) ?? ""}`}>{workingOn.course}</span>} {workingOn.title}
          </p>
        )}
        {workingOn && phase === "focus" && <FocusStep steps={stepLists[workingOn.id] ?? []} onChange={(steps) => onStepsChange(workingOn.id, steps)} onMarkDone={() => onMarkDone(workingOn.id)} />}
        {typingTask && customTask.trim() && phase === "focus" && <p className="timer-task">{customTask.trim()}</p>}
        <div className="timer-controls">
          {status === "running" ? (
            <button type="button" className="big" onClick={pause}>
              Pause
            </button>
          ) : (
            <button type="button" className="big" onClick={start}>
              {status === "paused" ? "Resume" : "Start"}
            </button>
          )}
          <button type="button" className="secondary" onClick={reset} disabled={status === "idle" && remainingMs === phaseLengthMs(phase, settings)}>
            Reset
          </button>
          <button type="button" className="secondary" onClick={skip}>
            Skip
          </button>
        </div>
        <p className="timer-stats">
          Up next: {PHASE_LABELS[upcoming].toLowerCase()} ({upcomingMinutes} min) · Sessions completed: {completedFocus}
        </p>
        {blockingActive && (
          <p className="blocking-status">
            {extensionReady
              ? `🚫 Blocking ${blocking.sites.length === 1 ? blocking.sites[0] : `${blocking.sites.length} sites`} until this session ends`
              : "Site blocking is on, but the blocker extension isn't installed. See Blocked sites below."}
          </p>
        )}
      </div>
    ),
    stats: (
      <Fold id="focus:stats" title="Focus stats" summary={(now) => statsSummary(focusStats(focusSessions, now))}>
        <FocusStatsCard sessions={focusSessions} courses={courses} />
      </Fold>
    ),
    blocked: (
      <Fold id="focus:blocked" title="Blocked sites" summary={blockedSummary(blocking)}>
        <BlockedSitesCard blocking={blocking} onChange={changeBlocking} extension={extension} />
      </Fold>
    ),
    settings: (
      <details className="timer-settings">
        <summary>
          Timer settings{" "}
          <span className="count">
            · {settings.focusMinutes} / {settings.shortBreakMinutes} / {settings.longBreakMinutes} min
          </span>
        </summary>
        <h3>Lengths</h3>
        <div className="presets">
          {PRESETS.map(({ label, ...lengths }) => (
            <button key={label} type="button" className="secondary small" onClick={() => updateSettings(lengths)}>
              {label}
            </button>
          ))}
        </div>
        <div className="settings-grid">
          <NumberSetting label="Focus (minutes)" value={settings.focusMinutes} limits={SETTING_LIMITS.focusMinutes} onCommit={(focusMinutes) => updateSettings({ focusMinutes })} />
          <NumberSetting
            label="Short break (minutes)"
            value={settings.shortBreakMinutes}
            limits={SETTING_LIMITS.shortBreakMinutes}
            onCommit={(shortBreakMinutes) => updateSettings({ shortBreakMinutes })}
          />
          <NumberSetting
            label="Long break (minutes)"
            value={settings.longBreakMinutes}
            limits={SETTING_LIMITS.longBreakMinutes}
            onCommit={(longBreakMinutes) => updateSettings({ longBreakMinutes })}
          />
          <NumberSetting
            label="Rounds before a long break"
            value={settings.roundsBeforeLongBreak}
            limits={SETTING_LIMITS.roundsBeforeLongBreak}
            onCommit={(roundsBeforeLongBreak) => updateSettings({ roundsBeforeLongBreak })}
          />
        </div>
        {status !== "idle" && <p className="help">New lengths take effect from the next phase.</p>}
        <h3>When time's up</h3>
        <label className="checkbox">
          <input type="checkbox" checked={settings.sound} onChange={(event) => updateSettings({ sound: event.target.checked })} />
          Play a sound
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={settings.notifications} onChange={(event) => updateSettings({ notifications: event.target.checked })} />
          Show a browser notification
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={settings.autoStartNext} onChange={(event) => updateSettings({ autoStartNext: event.target.checked })} />
          Start the next phase automatically
        </label>
      </details>
    ),
  };

  return (
    <div className="focus">
      <h2 className="view-title">Focus</h2>
      {sectionOrder.map((section) => (
        <Fragment key={section}>{sections[section]}</Fragment>
      ))}
    </div>
  );
}

// Lets the user type freely, then checks the number when they leave the field or press Enter.
function NumberSetting({ label, value, limits, onCommit }: { label: string; value: number; limits: { min: number; max: number }; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setDraft(String(value));
  }
  const id = `setting-${label.replace(/\W+/g, "-").toLowerCase()}`;

  function commit() {
    const number = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(number)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(limits.max, Math.max(limits.min, Math.round(number)));
    setDraft(String(clamped));
    onCommit(clamped);
  }

  return (
    <div className="number-setting">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={limits.min}
        max={limits.max}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && commit()}
      />
    </div>
  );
}

// Minutes focused today and this week, per class, and the streak of days in a row.
function FocusStatsCard({ sessions, courses }: { sessions: FocusSession[]; courses: string[] }) {
  // Moves with the clock, so "today" starts over at midnight while the app is open.
  const stats = focusStats(sessions, useMinute());
  const colors = courseColorClasses(courses);
  const most = Math.max(1, ...stats.byCourse.map(({ minutes }) => minutes));
  const time = (minutes: number) => (minutes === 0 ? "0m" : formatMinutes(minutes));
  return (
    <section className="section focus-stats" aria-labelledby="focus-stats-title">
      <h2 id="focus-stats-title">Your focus stats</h2>
      {sessions.length === 0 ? (
        <p className="help">Finish a focus session and your minutes, classes, and streak show up here.</p>
      ) : (
        <>
          <div className="stat-tiles">
            <div className="stat-tile">
              <span className="stat-value">{time(stats.todayMinutes)}</span>
              <span className="stat-label">today</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{time(stats.weekMinutes)}</span>
              <span className="stat-label">this week</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">
                {stats.streak > 0 ? "🔥 " : ""}
                {stats.streak} day{stats.streak === 1 ? "" : "s"}
              </span>
              <span className="stat-label">{stats.streak > 0 && !stats.focusedToday ? "streak (focus today to keep it)" : "in a row"}</span>
            </div>
          </div>
          {stats.byCourse.length > 0 && (
            <ul className="course-bars" aria-label="This week by class">
              {stats.byCourse.map(({ course, minutes }) => (
                <li key={course || "other"} className={colors.get(course) ?? ""}>
                  <span className="course-bar-name">{course || "Other"}</span>
                  <span className="course-bar-track">
                    <span className="course-bar-fill" style={{ width: `${(minutes / most) * 100}%` }} />
                  </span>
                  <span className="course-bar-time">{formatMinutes(minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

// The next step of the assignment being worked on, to check off without leaving the timer.
function FocusStep({ steps, onChange, onMarkDone }: { steps: Step[]; onChange: (steps: Step[]) => void; onMarkDone: () => void }) {
  if (steps.length === 0) return null;
  const next = nextStep(steps);
  const { done, total } = stepProgress(steps);
  if (!next) return <AllStepsDone onMarkDone={onMarkDone} />;
  return (
    <label className="focus-step">
      <input type="checkbox" checked={false} onChange={() => onChange(toggleStep(steps, next.id))} />
      <span>
        <span className="focus-step-label">
          Next step ({done + 1} of {total}):
        </span>{" "}
        {next.text}
      </span>
    </label>
  );
}
