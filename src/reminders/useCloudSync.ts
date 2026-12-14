import { useEffect, useRef, useState } from "react";
import { isGuest } from "../guest";
import { loadDoneIds, loadFeedUrl, loadSnoozes } from "../storage";
import type { CloudSettings } from "./cloud";
import { buildPayload, cloudRequest } from "./cloud";
import { plural } from "../format";
import { recordHealth } from "../health/store";
import type { ReminderItem, ReminderSettings } from "./reminders";

// Changes are sent a few seconds after they settle, and the list is re-sent every half hour while
// the app is open so the cloud never goes long without hearing from it.
const SETTLE_MS = 4000;
const RESEND_EVERY_MS = 30 * 60 * 1000;

export interface SyncState {
  lastSyncAt: number;
  error: string;
}

// Sends the reminder list to the cloud worker whenever it changes. Check-offs, snoozes, and the
// Canvas link are read from storage, where their tabs keep them up to date.
export function useCloudSync(cloud: CloudSettings, settings: ReminderSettings, items: ReminderItem[]): { state: SyncState; syncNow: () => Promise<void> } {
  const [state, setState] = useState<SyncState>({ lastSyncAt: 0, error: "" });
  const latest = useRef({ cloud, settings, items });
  useEffect(() => {
    latest.current = { cloud, settings, items };
  });

  async function syncNow() {
    const { cloud: current, settings: currentSettings, items: currentItems } = latest.current;
    // A guest's list never replaces the owner's cloud reminders.
    if (!current.connected || isGuest()) return;
    const payload = buildPayload(
      currentSettings,
      currentItems,
      { feedUrl: loadFeedUrl(), doneIds: loadDoneIds(), snoozes: loadSnoozes(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      new Date(),
    );
    const startedAt = Date.now();
    try {
      await cloudRequest(current, "/sync", payload);
      recordHealth("cloud", "ok", `Sent the cloud your reminder list (${plural(currentItems.length, "item")})`, Date.now() - startedAt);
      setState({ lastSyncAt: Date.now(), error: "" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't sync.";
      recordHealth("cloud", "error", `Couldn't send the cloud your reminder list: ${message}`, Date.now() - startedAt);
      setState((previous) => ({ ...previous, error: message }));
    }
  }
  const sync = useRef(syncNow);
  useEffect(() => {
    sync.current = syncNow;
  });

  useEffect(() => {
    if (!cloud.connected) return;
    const timer = window.setTimeout(() => void sync.current(), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [cloud, settings, items]);

  useEffect(() => {
    if (!cloud.connected) return;
    const timer = window.setInterval(() => void sync.current(), RESEND_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [cloud.connected]);

  return { state, syncNow: () => sync.current() };
}
