// How syncing with the other device is going, for the line in 🔔 Reminders → Cloud.

import { useSyncExternalStore } from "react";

export interface SyncStatus {
  // When the last round finished (0: not yet).
  lastSyncAt: number;
  // Changes from the other device are waiting until this one isn't busy (see hold.ts).
  waiting: boolean;
  error: string;
}

let status: SyncStatus = { lastSyncAt: 0, waiting: false, error: "" };
const listeners = new Set<() => void>();

export function setSyncStatus(next: SyncStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}
