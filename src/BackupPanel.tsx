import { useState } from "react";
import type { ChangeEvent } from "react";
import type { Backup } from "./backup";
import { backupFileName, backupSummary, makeBackup, parseBackup, restoreBackup } from "./backup";
import { readSaved, SAVED_KEYS, writeSaved } from "./storage";
import TrashPanel from "./TrashPanel";

const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function BackupPanel({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState("");
  const [chosen, setChosen] = useState<Backup | null>(null);
  const [error, setError] = useState("");
  const [showingTrash, setShowingTrash] = useState(false);

  function download() {
    const now = new Date();
    const backup = makeBackup(SAVED_KEYS, readSaved, now);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    link.download = backupFileName(now);
    link.click();
    URL.revokeObjectURL(link.href);
    setStatus(`Saved ${link.download} to your Downloads folder.`);
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // so choosing the same file again still works
    setChosen(null);
    setError("");
    if (!file) return;
    const result = parseBackup(await file.text(), SAVED_KEYS);
    if (typeof result === "string") {
      setError(result);
    } else {
      setChosen(result);
    }
  }

  function restore() {
    if (!chosen) return;
    if (!restoreBackup(chosen, SAVED_KEYS, readSaved, writeSaved)) {
      setError("The browser didn't have room to restore it, so nothing was changed. Try removing your background photo first.");
      return;
    }
    setStatus("Restored! Reloading…");
    setChosen(null);
    // Reloading makes every tab read the restored data.
    window.setTimeout(() => window.location.reload(), 500);
  }

  const summary = chosen ? backupSummary(chosen) : [];

  return (
    <section className="theme-editor backup-panel" aria-labelledby="backup-title">
      <div className="section-header">
        <h2 id="backup-title">Backup</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">
        Your notes, flashcards, daily list, big events, added assignments, and settings are saved only in this browser. Download a backup now and then so
        clearing browser data can't erase them, or to move everything to another computer. The file includes your reminder email and phone topic, so keep it
        to yourself.
      </p>

      <h3>Save</h3>
      <button type="button" className="small" onClick={download}>
        Download backup
      </button>

      <h3>Trash</h3>
      <button type="button" className={showingTrash ? "small" : "secondary small"} onClick={() => setShowingTrash(!showingTrash)} aria-expanded={showingTrash}>
        🗑️ {showingTrash ? "Hide Trash" : "Open Trash"}
      </button>
      {showingTrash && <TrashPanel />}

      <h3>Restore</h3>
      <label className="backup-file">
        <span>Choose a backup file</span>
        <input type="file" accept=".json,application/json" onChange={(event) => void choose(event)} />
      </label>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {chosen && (
        <div className="backup-confirm">
          <p>
            Backup from <strong>{chosen.savedAt ? dateFormat.format(chosen.savedAt) : "an unknown date"}</strong>
            {summary.length > 0 ? ` with ${summary.join(", ")}.` : "."}
          </p>
          <p className="help">Restoring replaces everything currently in the app with what's in this backup.</p>
          <div className="theme-footer">
            <button type="button" className="small" onClick={restore}>
              Restore this backup
            </button>
            <button type="button" className="secondary small" onClick={() => setChosen(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {status && (
        <p className="help" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
