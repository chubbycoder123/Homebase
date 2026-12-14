import { useEffect, useState } from "react";
import { useMinute } from "./clock";
import { formatDateTime } from "./format";
import type { HealthSource } from "./health/log";
import type { CloudHealth, RowLevel } from "./health/status";
import { healthRows, testRows, tookText } from "./health/status";
import { SELF_CHECK_PREFIX } from "./health/selfCheck";
import { clearHealthLog, useHealthLog } from "./health/store";
import { sendHealthLogSoon } from "./health/upload";

interface HealthPanelProps {
  cloud: CloudHealth;
  onRefreshCloud: () => Promise<void>;
  onClose: () => void;
}

const SOURCE_NAMES: Record<HealthSource, string> = { canvas: "Canvas", email: "Email", sync: "Sync", cloud: "Cloud", app: "App" };
const LEVEL_SIGNS: Record<RowLevel, string> = { ok: "✓", warn: "!", error: "✕", off: "–" };
const LEVEL_WORDS: Record<RowLevel, string> = { ok: "Working", warn: "Needs a look", error: "Problem", off: "Not in use" };
const SHOWN_AT_FIRST = 30;

const timeOnly = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

// ☰ More → 🩺 Health: how the background checks are doing, and a log of what happened.
export default function HealthPanel({ cloud, onRefreshCloud, onClose }: HealthPanelProps) {
  const now = useMinute();
  const log = useHealthLog();
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [showingAll, setShowingAll] = useState(false);
  const [checking, setChecking] = useState(false);
  // Opening Health sends the log to the cloud soon, so Claude can read the same thing (upload.ts).
  useEffect(sendHealthLogSoon, []);
  const rows = healthRows(log, cloud, now);
  const tests = testRows(log, cloud, now, SELF_CHECK_PREFIX);
  const shownLog = onlyProblems ? log.filter((event) => event.level !== "ok") : log;
  const visibleLog = showingAll ? shownLog : shownLog.slice(0, SHOWN_AT_FIRST);

  async function checkCloud() {
    setChecking(true);
    try {
      await onRefreshCloud();
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="theme-editor health-panel" aria-labelledby="health-title">
      <div className="section-header">
        <h2 id="health-title">Health</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">
        What Homebase does in the background, and whether it's working. A red line means something failed or has gone quiet for too long. This log stays on
        this device and never keeps links, keys, or email contents.
      </p>

      <ul className="health-rows" aria-label="How each part is doing">
        {rows.map((row) => (
          <HealthLine key={row.id} {...row} />
        ))}
      </ul>

      <h3>Automated tests</h3>
      <p className="help">
        The laptop runs the browser tests (6 everyday tasks, and a simulated user doing a few hundred random things) once a day, and each device checks its
        own saved data the first time the app opens each day. Full reports with screenshots stay on the laptop, in the test-reports folder.
      </p>
      <ul className="health-rows" aria-label="Automated tests">
        {tests.map((row) => (
          <HealthLine key={row.id} {...row} />
        ))}
      </ul>
      {cloud.connected && (
        <button type="button" className="secondary small" onClick={() => void checkCloud()} disabled={checking}>
          {checking ? "Asking the cloud…" : "Ask the cloud now"}
        </button>
      )}

      <h3>Recent activity</h3>
      <div className="button-row">
        <label className="checkbox">
          <input type="checkbox" checked={onlyProblems} onChange={(event) => setOnlyProblems(event.target.checked)} />
          <span>Only problems</span>
        </label>
        {log.length > 0 && (
          <button type="button" className="secondary small" onClick={clearHealthLog}>
            Clear log
          </button>
        )}
      </div>
      {shownLog.length === 0 ? (
        <p className="help">{onlyProblems ? "No problems recorded. 🎉" : "Nothing recorded yet. Canvas, email, and sync checks show up here as they happen."}</p>
      ) : (
        <ol className="health-log">
          {visibleLog.map((event, index) => (
            <li key={`${index}-${event.source}-${event.since}`} className={`level-${event.level}`}>
              <span className="health-when">{formatDateTime(new Date(event.at), false)}</span>
              <span className="health-source">{SOURCE_NAMES[event.source]}</span>
              <span>
                {event.message}
                {event.ms !== undefined && <span className="help"> · {tookText(event)}</span>}
                {event.count > 1 && (
                  <span className="help">
                    {" "}
                    (×{event.count} since {timeOnly.format(event.since)})
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {!showingAll && shownLog.length > SHOWN_AT_FIRST && (
        <button type="button" className="link-button" onClick={() => setShowingAll(true)}>
          Show all {shownLog.length}
        </button>
      )}

    </section>
  );
}

// One status line: a sign, a name, and what's going on, with any notes under it.
function HealthLine({ label, level, detail, notes = [] }: { label: string; level: RowLevel; detail: string; notes?: string[] }) {
  return (
    <li className={`health-row level-${level}`}>
      <span className="health-sign" aria-hidden="true">
        {LEVEL_SIGNS[level]}
      </span>
      <span>
        <strong>{label}</strong> <span className="visually-hidden">({LEVEL_WORDS[level]})</span>
        <span className="health-detail">{detail}</span>
        {notes.length > 0 && (
          <ul className="health-notes">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </span>
    </li>
  );
}
