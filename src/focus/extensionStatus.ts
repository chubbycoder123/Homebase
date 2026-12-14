// Whether the Coursework browser extension is here, and whether it's the newest version
// (2026-11-13, Ryan's request), so the app can tell a new user to get it and an existing user to
// update it. The extension's helper script says hello with its version when asked; versions before
// 1.8.0 didn't say, so a hello without one is out of date.

import { useSyncExternalStore } from "react";
import manifestJson from "../../extension/manifest.json?raw";
import { isGuest } from "../guest";
import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "./blocking";

export const NEWEST_EXTENSION_VERSION: string = (JSON.parse(manifestJson) as { version: string }).version;
// The oldest version that didn't say its version.
const OLDEST_KNOWN = "1.7.0";
// How long to wait for a hello before deciding there's no extension.
export const EXTENSION_WAIT_MS = 3000;

export type ExtensionStatus =
  | { kind: "checking" }
  // Phones and browsers that can't run it (or a guest): nothing to say.
  | { kind: "unsupported" }
  | { kind: "missing" }
  | { kind: "outdated"; version: string }
  | { kind: "current"; version: string };

// Negative when a is older than b.
export function compareVersions(a: string, b: string): number {
  const partsA = a.split(".").map(Number);
  const partsB = b.split(".").map(Number);
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const difference = (partsA[i] || 0) - (partsB[i] || 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function statusFromHello(version: unknown): ExtensionStatus {
  const said = typeof version === "string" && /^\d+(\.\d+){0,3}$/.test(version) ? version : OLDEST_KNOWN;
  return compareVersions(said, NEWEST_EXTENSION_VERSION) < 0 ? { kind: "outdated", version: said } : { kind: "current", version: said };
}

// The extension runs in Edge and Chrome on a computer.
export function canRunExtension(userAgent: string): boolean {
  return /Chrome\/|Edg\//.test(userAgent) && !/Android|iPhone|iPad|Mobi/i.test(userAgent);
}

let status: ExtensionStatus = { kind: "checking" };
let started = false;
const listeners = new Set<() => void>();

function set(next: ExtensionStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

function start(): void {
  if (started) return;
  started = true;
  window.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as { source?: string; type?: string; version?: unknown } | null;
    if (event.source !== window || data?.source !== EXTENSION_MESSAGE_SOURCE || data.type !== "ready") return;
    set(statusFromHello(data.version));
  });
  window.postMessage({ source: APP_MESSAGE_SOURCE, type: "ping" }, window.location.origin);
  window.setTimeout(() => {
    if (status.kind !== "checking") return;
    set(isGuest() || !canRunExtension(navigator.userAgent) ? { kind: "unsupported" } : { kind: "missing" });
  }, EXTENSION_WAIT_MS);
}

export function useExtensionStatus(): ExtensionStatus {
  return useSyncExternalStore(
    (listener) => {
      start();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

// Tests start each case fresh.
export function forgetExtensionStatus(): void {
  status = { kind: "checking" };
  started = false;
}

// "Not now" hides the notice until a newer extension comes out (kept on this computer only).
const DISMISSED_KEY = "extensionNoticeDismissed";

export function noticeKey(current: ExtensionStatus): string {
  return `${current.kind}:${NEWEST_EXTENSION_VERSION}`;
}

export function loadDismissedNotice(): string {
  try {
    return localStorage.getItem(DISMISSED_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveDismissedNotice(key: string): void {
  try {
    localStorage.setItem(DISMISSED_KEY, key);
  } catch {
    // Without storage, the notice comes back next time the app opens.
  }
}
