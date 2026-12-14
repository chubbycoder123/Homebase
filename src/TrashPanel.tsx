import { useEffect, useState } from "react";
import { loadTrash } from "./storage";
import { deleteForever, emptyTrash, restoreFromTrash, TRASH_CHANGED } from "./trash/bin";
import type { TrashItem } from "./trash/trash";
import { pruneTrash, TRASH_DAYS, TRASH_KINDS } from "./trash/trash";

const deletedFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Everything deleted in the last 30 days, with Restore and Delete forever.
export default function TrashPanel() {
  const [trash, setTrash] = useState(() => pruneTrash(loadTrash(), new Date()));
  const [confirmingEmpty, setConfirmingEmpty] = useState(false);
  const [status, setStatus] = useState("");

  // Stays current if something is deleted while the Trash is open.
  useEffect(() => {
    const reload = () => setTrash(pruneTrash(loadTrash(), new Date()));
    window.addEventListener(TRASH_CHANGED, reload);
    return () => window.removeEventListener(TRASH_CHANGED, reload);
  }, []);

  function restore(item: TrashItem) {
    restoreFromTrash(item);
    setStatus(`Restored “${item.label}”.`);
  }

  function remove(item: TrashItem) {
    deleteForever(item);
    setStatus(`Deleted “${item.label}” for good.`);
  }

  return (
    <div className="trash-panel">
      <p className="help">Deleted notes, flashcard decks, added assignments, big events, daily tasks, and class times stay here for {TRASH_DAYS} days.</p>
      {trash.length === 0 ? (
        <p className="status">The Trash is empty.</p>
      ) : (
        TRASH_KINDS.map(({ kind, label }) => {
          const items = trash.filter((item) => item.kind === kind);
          if (items.length === 0) return null;
          return (
            <div key={kind} className="trash-group">
              <h4>
                {label} <span className="count">{items.length}</span>
              </h4>
              <ul className="trash-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <span className="trash-text">
                      <span className="trash-label">{item.label || "(untitled)"}</span>
                      <span className="trash-meta">
                        {item.course && `${item.course} · `}deleted {deletedFormat.format(item.deletedAt)}
                      </span>
                    </span>
                    <span className="trash-actions">
                      <button type="button" className="small" onClick={() => restore(item)}>
                        Restore
                      </button>
                      <button type="button" className="secondary small" onClick={() => remove(item)}>
                        Delete forever
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
      {status && (
        <p className="help" role="status">
          {status}
        </p>
      )}
      {trash.length > 0 && (
        <div className="theme-footer">
          {confirmingEmpty ? (
            <>
              <span>{trash.length === 1 ? "Delete the 1 item for good?" : `Delete all ${trash.length} items for good?`}</span>
              <button
                type="button"
                className="small danger"
                onClick={() => {
                  emptyTrash();
                  setConfirmingEmpty(false);
                  setStatus("Emptied the Trash.");
                }}
              >
                Yes, empty it
              </button>
              <button type="button" className="secondary small" onClick={() => setConfirmingEmpty(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="secondary small" onClick={() => setConfirmingEmpty(true)}>
              Empty trash
            </button>
          )}
        </div>
      )}
    </div>
  );
}
