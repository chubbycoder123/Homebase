// The status lines at the top of ☰ More → 🩺 Health: how Canvas, email, syncing, and the cloud
// are doing, red when one is failing or has gone quiet for too long.

import { plural, timeAgo } from "../format";
import type { CloudStatus, TestRunSummary } from "../reminders/cloud";
import type { HealthEvent, HealthSource } from "./log";
import { latestFrom } from "./log";

export type RowLevel = "ok" | "warn" | "error" | "off";

export interface HealthRow {
  id: "canvas" | "email" | "sync" | "cloud";
  label: string;
  level: RowLevel;
  detail: string;
}

export interface CloudHealth {
  connected: boolean;
  status: CloudStatus | null;
  // Why the worker couldn't be asked, if it couldn't.
  error: string;
}

// Email is checked every 2 minutes and the other device every 30 seconds while the app is open.
export const EMAIL_QUIET_MS = 15 * 60_000;
export const SYNC_QUIET_MS = 10 * 60_000;
// The cloud runs every 5 minutes but only writes down a quiet run every 30 (its storage allows
// about 1,000 writes a day), so it's only late after 45.
export const CLOUD_QUIET_MS = 45 * 60_000;

// A check slower than this is a warning even when it worked: it's usually the first sign of a
// service starting to fail (2026-11-11).
export const SLOW_CHECK_MS = 10_000;

export function durationText(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

// "took 1.2 s", plus the slowest repeat when it was much slower.
export function tookText(event: Pick<HealthEvent, "ms" | "slowestMs" | "count">): string {
  if (event.ms === undefined) return "";
  const slowest = event.count > 1 && event.slowestMs !== undefined && event.slowestMs >= event.ms * 2 ? `, slowest ${durationText(event.slowestMs)}` : "";
  return `took ${durationText(event.ms)}${slowest}`;
}

function minutesText(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  return minutes < 120 ? plural(minutes, "minute") : plural(Math.round(minutes / 60), "hour");
}

function rowFromLog(log: readonly HealthEvent[], source: HealthSource, label: string, offText: string, quietMs: number | null, quietText: string, now: Date): HealthRow {
  const id = source as HealthRow["id"];
  const latest = latestFrom(log, source);
  if (!latest) return { id, label, level: "off", detail: offText };
  const when = timeAgo(new Date(latest.at), now);
  const took = tookText(latest);
  const timing = took ? ` · ${took}` : "";
  if (latest.level !== "ok") return { id, label, level: latest.level, detail: `${latest.message} · ${when}${timing}` };
  const quiet = now.getTime() - latest.at;
  if (quietMs !== null && quiet > quietMs) return { id, label, level: "warn", detail: `No check in ${minutesText(quiet)}. ${quietText}` };
  if (latest.ms !== undefined && latest.ms > SLOW_CHECK_MS) return { id, label, level: "warn", detail: `${latest.message} · ${when}, but slow: took ${durationText(latest.ms)}` };
  return { id, label, level: "ok", detail: `${latest.message} · ${when}${timing}` };
}

export function cloudRow(cloud: CloudHealth, now: Date): HealthRow {
  const base = { id: "cloud" as const, label: "Cloud" };
  if (!cloud.connected) return { ...base, level: "off", detail: "Cloud reminders aren't set up (☰ More → 🔔 Reminders)." };
  if (cloud.error) return { ...base, level: "error", detail: `Couldn't ask the cloud how it's doing: ${cloud.error}` };
  const status = cloud.status;
  if (!status) return { ...base, level: "off", detail: "Asking the cloud…" };
  if (!status.lastRunAt) return { ...base, level: "warn", detail: "The cloud hasn't run yet. It runs every 5 minutes once it has your reminder list." };
  const quiet = now.getTime() - status.lastRunAt;
  if (quiet > CLOUD_QUIET_MS) return { ...base, level: "error", detail: `The cloud hasn't run in ${minutesText(quiet)}. It should run every 5 minutes.` };
  const ran = `Ran ${timeAgo(new Date(status.lastRunAt), now)}`;
  if (status.lastError) return { ...base, level: "error", detail: `${ran}, but: ${status.lastError}` };
  if (status.canvasCount === 0) return { ...base, level: "warn", detail: `${ran}, but Canvas sent it 0 assignments. If you have work due, Canvas may have changed something.` };
  const canvas = typeof status.canvasCount === "number" ? `, read ${plural(status.canvasCount, "Canvas assignment")}` : "";
  return { ...base, level: "ok", detail: `${ran}${canvas}` };
}

export function healthRows(log: readonly HealthEvent[], cloud: CloudHealth, now: Date): HealthRow[] {
  return [
    rowFromLog(log, "canvas", "Canvas", "Not loaded on this device yet. Paste your Canvas link on the Assignments tab.", null, "", now),
    rowFromLog(log, "email", "Email", "Not checked on this device yet. Sign in on the Email tab.", EMAIL_QUIET_MS, "Open the Email tab to check now.", now),
    rowFromLog(log, "sync", "Sync", "Not syncing. Link your devices in ☰ More → 🔔 Reminders.", cloud.connected ? SYNC_QUIET_MS : null, "Your devices may be out of step.", now),
    cloudRow(cloud, now),
  ];
}

// The cloud problem worth telling you about when the app opens: it's the only check that happens
// out of sight, so nothing else on screen would show it.
export function cloudWarning(cloud: CloudHealth, now: Date): string | null {
  // Not reaching the cloud is usually this device being offline, which the cloud can't help.
  if (cloud.error) return null;
  const row = cloudRow(cloud, now);
  return row.level === "error" || (row.level === "warn" && cloud.status?.canvasCount === 0) ? row.detail : null;
}

// ---------- Automated tests (2026-11-11) ----------

export interface TestRow {
  id: "tasks" | "simulate" | "self-check";
  label: string;
  level: RowLevel;
  detail: string;
  // The first few problems, shown under the line.
  notes: string[];
}

// The laptop runs the browser tests at least once a day, so a result older than this means the
// runs have stopped.
export const TESTS_QUIET_MS = 2 * 24 * 60 * 60_000;

function testRunRow(id: "tasks" | "simulate", label: string, run: TestRunSummary | null | undefined, cloud: CloudHealth, now: Date): TestRow {
  if (!cloud.connected) return { id, label, level: "off", detail: "Results reach here through the cloud. Set it up in ☰ More → 🔔 Reminders.", notes: [] };
  if (!cloud.status) return { id, label, level: "off", detail: "Asking the cloud…", notes: [] };
  if (!run) return { id, label, level: "off", detail: `No run yet. On the laptop: npm run ${id === "tasks" ? "tasks" : "simulate"}.`, notes: [] };
  const when = timeAgo(new Date(run.finishedAt), now);
  const details = run.details.length > 0 ? ` · ${run.details.join(" · ")}` : "";
  if (run.failed > 0) return { id, label, level: "error", detail: `${run.failed} of ${run.total} failed · ${when}`, notes: run.failures.slice(0, 3) };
  const quiet = now.getTime() - run.finishedAt;
  if (quiet > TESTS_QUIET_MS) return { id, label, level: "warn", detail: `Last run ${when}, all passed. No run in ${Math.floor(quiet / 86_400_000)} days.`, notes: [] };
  const warnings = run.warnings.length > 0 ? ` · ${plural(run.warnings.length, "warning")}` : "";
  return { id, label, level: run.warnings.length > 0 ? "warn" : "ok", detail: `${run.passed} of ${run.total} passed · ${when}${details}${warnings}`, notes: run.warnings.slice(0, 3) };
}

export function testRows(log: readonly HealthEvent[], cloud: CloudHealth, now: Date, selfCheckPrefix: string): TestRow[] {
  const selfCheck = log.find((event) => event.source === "app" && event.message.startsWith(selfCheckPrefix));
  const selfCheckRow: TestRow = selfCheck
    ? { id: "self-check", label: "Daily self-check", level: selfCheck.level, detail: `${selfCheck.message.slice(selfCheckPrefix.length + 2)} · ${timeAgo(new Date(selfCheck.at), now)}`, notes: [] }
    : { id: "self-check", label: "Daily self-check", level: "off", detail: "Runs the first time the app opens each day.", notes: [] };
  return [testRunRow("tasks", "Task tests", cloud.status?.tests?.tasks, cloud, now), testRunRow("simulate", "Simulated user", cloud.status?.tests?.simulate, cloud, now), selfCheckRow];
}
