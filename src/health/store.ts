// The health log the whole app writes to (see log.ts), and the watcher for slow clicks and
// unexpected errors.

import { useSyncExternalStore } from "react";
import { loadHealthLog, saveHealthLog } from "../storage";
import type { HealthEvent, HealthLevel, HealthSource } from "./log";
import { addHealthEvent } from "./log";

let log: HealthEvent[] | null = null;
const listeners = new Set<() => void>();

function current(): HealthEvent[] {
  log ??= loadHealthLog();
  return log;
}

function publish(next: HealthEvent[]): void {
  log = next;
  saveHealthLog(next);
  for (const listener of listeners) listener();
}

// `ms` is how long the check took, when it's a timed check (Canvas, email, sync, the cloud).
export function recordHealth(source: HealthSource, level: HealthLevel, message: string, ms?: number): void {
  publish(addHealthEvent(current(), source, level, message, Date.now(), ms));
}

export function clearHealthLog(): void {
  publish([]);
}

// Reads the saved log again (tests, and guest mode switching which log is in use).
export function reloadHealthLog(): void {
  log = null;
  for (const listener of listeners) listener();
}

export function useHealthLog(): HealthEvent[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current,
  );
}

// A click or key press that takes this long to show its result feels laggy.
export const SLOW_MS = 300;
// At most one slow-action line this often, so one slow moment doesn't fill the log.
const SLOW_LOG_GAP_MS = 30_000;

function openTabName(): string {
  const tab = document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.replace(/[^\p{L}\p{N}\s]/gu, "").trim();
  return tab ? ` on the ${tab} tab` : "";
}

// Records clicks and key presses that took a long time to show their result, and errors nothing
// else caught. Returns a function that stops watching.
export function startHealthWatch(): () => void {
  let lastSlowAt = 0;
  let observer: PerformanceObserver | null = null;
  if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("event")) {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration < SLOW_MS || !["click", "keydown", "pointerup"].includes(entry.name)) continue;
        const now = Date.now();
        if (now - lastSlowAt < SLOW_LOG_GAP_MS) continue;
        lastSlowAt = now;
        const action = entry.name === "keydown" ? "A key press" : "A click";
        recordHealth("app", "warn", `Slow: ${action}${openTabName()} took ${Math.round(entry.duration)} ms to show its result`);
      }
    });
    observer.observe({ type: "event", buffered: false, durationThreshold: SLOW_MS } as PerformanceObserverInit);
  }
  const onError = (event: ErrorEvent) => {
    // The browser's harmless layout notice, not a real problem.
    if (event.message?.includes("ResizeObserver loop")) return;
    recordHealth("app", "error", `Unexpected error: ${event.message || "unknown"}`);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    recordHealth("app", "error", `Unexpected error: ${reason}`);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    observer?.disconnect();
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
