// Runs the laptop–phone sync (dataSync.ts) while the app is open and the cloud is connected:
// a few seconds after something is saved here, every 30 seconds while the app is on screen, and
// right away when you come back to it. Calls onIncoming after the other device's changes are saved
// here, so the screens can reload them.

import { useEffect, useRef } from "react";
import { isGuest } from "../guest";
import { cloudRequest } from "../reminders/cloud";
import { loadCloud, loadSyncBase, readSaved, saveSyncBase, SYNC_KEYS, writeSaved } from "../storage";
import type { SyncDeps } from "./dataSync";
import { noteLocalChanges, syncOnce } from "./dataSync";
import { canApplyNow } from "./hold";
import { setSyncStatus } from "./status";
import { plural } from "../format";
import { recordHealth } from "../health/store";

const CHECK_EVERY_MS = 30_000;
const WATCH_EVERY_MS = 3_000;
// Changes are sent once they settle, not on every keystroke.
const SETTLE_MS = 4_000;

const deps: SyncDeps = {
  keys: SYNC_KEYS,
  read: readSaved,
  write: (key, value) => void writeSaved(key, value),
  loadBase: loadSyncBase,
  saveBase: saveSyncBase,
  request: (path, body) => cloudRequest(loadCloud(), path, body),
  canApply: canApplyNow,
  now: () => Date.now(),
};

export function useDataSync(onIncoming: () => void): void {
  const incoming = useRef(onIncoming);
  useEffect(() => {
    incoming.current = onIncoming;
  });

  useEffect(() => {
    if (isGuest()) return;
    let running = false;
    let runAgain = false;
    let waiting = false;
    let lastTryAt = 0;
    let lastSyncAt = 0;
    let settleTimer = 0;
    let lastChanged = "";

    async function run() {
      if (!loadCloud().connected) return;
      if (running) {
        runAgain = true;
        return;
      }
      running = true;
      lastTryAt = Date.now();
      try {
        const result = await syncOnce(deps);
        waiting = result.kind === "waiting";
        if (result.kind === "synced") {
          lastSyncAt = Date.now();
          recordHealth("sync", "ok", result.incoming.length > 0 ? `Synced, ${plural(result.incoming.length, "change")} from your other device` : "In step with your other devices", Date.now() - lastTryAt);
        }
        setSyncStatus({ lastSyncAt, waiting, error: "" });
        if (result.kind === "synced" && result.incoming.length > 0) incoming.current();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't sync.";
        recordHealth("sync", "error", `Couldn't sync with your other devices: ${message}`, Date.now() - lastTryAt);
        setSyncStatus({ lastSyncAt, waiting: false, error: message });
      } finally {
        running = false;
        if (runAgain) {
          runAgain = false;
          void run();
        }
      }
    }

    function watch() {
      const changed = noteLocalChanges(deps).join(",");
      if (changed && changed !== lastChanged) {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => void run(), SETTLE_MS);
      }
      lastChanged = changed;
      // Waiting changes go in as soon as this device isn't busy; a device that just connected
      // starts right away instead of at the next 30-second check.
      const neverSynced = loadSyncBase() === null && Date.now() - lastTryAt > CHECK_EVERY_MS;
      if ((waiting && canApplyNow()) || (neverSynced && loadCloud().connected)) void run();
    }

    function comeBack() {
      if (document.visibilityState === "visible") void run();
    }

    void run();
    const check = window.setInterval(comeBack, CHECK_EVERY_MS);
    const watcher = window.setInterval(watch, WATCH_EVERY_MS);
    document.addEventListener("visibilitychange", comeBack);
    return () => {
      window.clearInterval(check);
      window.clearInterval(watcher);
      window.clearTimeout(settleTimer);
      document.removeEventListener("visibilitychange", comeBack);
    };
  }, []);
}
