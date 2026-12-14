// One clock for the whole app that moves on each new minute, so lists sorted by time (overdue,
// due today, countdowns, folded summaries) keep up while the app stays open, even overnight.
// Every screen shares one timer, and it only redraws when the minute changes.

import { useState, useSyncExternalStore } from "react";

const CHECK_EVERY_MS = 5_000;
const listeners = new Set<() => void>();
let current = new Date();
let timer: number | undefined;

const minuteOf = (date: Date) => Math.floor(date.getTime() / 60_000);

function tick() {
  const now = new Date();
  if (minuteOf(now) === minuteOf(current)) return;
  current = now;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === undefined) {
    tick();
    timer = window.setInterval(tick, CHECK_EVERY_MS);
    // A laptop waking from sleep catches up right away instead of on the next check.
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
      document.removeEventListener("visibilitychange", tick);
    }
  };
}

// The current time, updated once a minute.
export function useMinute(): Date {
  return useSyncExternalStore(subscribe, () => current);
}

// A value recomputed each minute, kept the same while the minute changed nothing in it, so other
// screens only redraw when it really changed. It changes when its sources change (the lists it's
// made from) or when its key (what the minute decides, like which assignments are overdue) does.
export function useSameEachMinute<T>(value: T, sources: readonly unknown[], key: string): T {
  const [kept, setKept] = useState({ value, sources, key });
  const changed = kept.key !== key || kept.sources.length !== sources.length || kept.sources.some((source, index) => source !== sources[index]);
  if (changed) {
    setKept({ value, sources, key });
    return value;
  }
  return kept.value;
}
