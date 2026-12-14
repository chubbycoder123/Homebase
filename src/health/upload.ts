// Sends this device's 🩺 Health log to the cloud worker, so Claude can read it from the laptop with
// `npm run health` instead of Ryan copying it over (2026-11-12, Ryan's request). Only when the
// cloud is connected, never for a guest. The log's messages already have links and keys taken out.
//
// The cloud keeps it in KV, which allows about 1,000 writes a day on the free plan, so a changed
// log goes out at most every 15 minutes, or within half a minute when 🩺 Health is opened (that's
// when there's something to look at).

import { useEffect, useRef, useState } from "react";
import { isGuest } from "../guest";
import type { CloudSettings } from "../reminders/cloud";
import { cloudRequest } from "../reminders/cloud";
import { loadDeviceId } from "../storage";
import type { HealthEvent } from "./log";
import { useHealthLog } from "./store";

export const UPLOAD_EVERY_MS = 15 * 60_000;
export const UPLOAD_SOONEST_MS = 30_000;
// Waits for a burst of changes (a few checks finishing together) to settle.
const SETTLE_MS = 5000;

export interface HealthReport {
  deviceId: string;
  device: string;
  log: HealthEvent[];
}

// "laptop · installed app · coursework-dashboard.coursework.workers.dev", so a copy running on the
// laptop itself (localhost) or in a browser tab can be told apart from the installed app.
export function deviceLabel(userAgent: string, installed: boolean, host: string): string {
  const kind = /Android|iPhone|iPad|Mobi/i.test(userAgent) ? "phone" : "laptop";
  return [kind, installed ? "installed app" : "browser tab", host].join(" · ");
}

// How long to wait before sending, given when the log last went out.
export function uploadDelay(lastSentAt: number, now: number, gap: number): number {
  return Math.max(SETTLE_MS, lastSentAt + gap - now);
}

let askToSendSoon: (() => void) | null = null;

// Called when 🩺 Health opens.
export function sendHealthLogSoon(): void {
  askToSendSoon?.();
}

export function useHealthUpload(cloud: CloudSettings): void {
  const log = useHealthLog();
  const [askedAt, setAskedAt] = useState(0);
  const lastSent = useRef<{ at: number; log: readonly HealthEvent[] | null }>({ at: 0, log: null });

  useEffect(() => {
    askToSendSoon = () => setAskedAt(Date.now());
    return () => {
      askToSendSoon = null;
    };
  }, []);

  useEffect(() => {
    if (!cloud.connected || isGuest() || log === lastSent.current.log) return;
    const gap = askedAt >= lastSent.current.at && askedAt > 0 ? UPLOAD_SOONEST_MS : UPLOAD_EVERY_MS;
    const timer = window.setTimeout(() => {
      const installed = typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches;
      const report: HealthReport = { deviceId: loadDeviceId(), device: deviceLabel(navigator.userAgent, installed, location.host), log };
      lastSent.current = { at: Date.now(), log };
      // A failure isn't put in the log (that would change the log and send again); the next change
      // tries again.
      cloudRequest(cloud, "/health-log", report).catch(() => undefined);
    }, uploadDelay(lastSent.current.at, Date.now(), gap));
    return () => window.clearTimeout(timer);
  }, [cloud, log, askedAt]);
}
