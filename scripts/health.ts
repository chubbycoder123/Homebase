// npm run health: prints each device's 🩺 Health log, as the app last sent it to the cloud
// (src/health/upload.ts), plus the cloud's own status. It's how Claude reads what Ryan's Health panel
// shows (2026-11-12). Needs HOMEBASE_CLOUD_LINK in .env (browser-tests/README.md); never prints it.
//
//   npm run health          the latest line from each place, then the newest 40 log lines
//   npm run health -- --all every log line

import { readCloudLink } from "../browser-tests/cloudLink.ts";

interface HealthEvent {
  at: number;
  source: string;
  level: "ok" | "warn" | "error";
  message: string;
  count: number;
  since: number;
  ms?: number;
}

interface DeviceReport {
  deviceId: string;
  device: string;
  sentAt: number;
  log: HealthEvent[];
}

interface TestRun {
  passed: number;
  total: number;
  finishedAt: number;
  failures: string[];
}

interface CloudStatus {
  lastRunAt: number;
  lastError: string;
  canvasCount?: number | null;
  gmailConnected: boolean;
  gmailBroken: boolean;
  tests?: { tasks: TestRun | null; simulate: TestRun | null };
}

const MARK = { ok: "✓", warn: "!", error: "✗" } as const;
const SOURCES = ["canvas", "email", "sync", "cloud", "app"];

function ago(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

function when(at: number): string {
  return new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function line(event: HealthEvent): string {
  const repeats = event.count > 1 ? ` (×${event.count} since ${when(event.since)})` : "";
  const took = event.ms !== undefined ? ` · took ${event.ms} ms` : "";
  return `${MARK[event.level]} ${when(event.at)}  ${event.source.padEnd(6)} ${event.message}${repeats}${took}`;
}

async function get<T>(cloud: { url: string; key: string }, path: string): Promise<T> {
  const response = await fetch(`${cloud.url}${path}`, { headers: { Authorization: `Bearer ${cloud.key}` } });
  if (!response.ok) throw new Error(`the cloud answered ${response.status} for ${path}`);
  return (await response.json()) as T;
}

async function main(): Promise<void> {
  const cloud = readCloudLink();
  if (!cloud) {
    console.log("No HOMEBASE_CLOUD_LINK in .env (see browser-tests/README.md), so there's nothing to read.");
    process.exitCode = 1;
    return;
  }
  const showAll = process.argv.includes("--all");
  const [status, { devices }] = await Promise.all([get<CloudStatus>(cloud, "/status"), get<{ devices: DeviceReport[] }>(cloud, "/health-log")]);

  console.log("☁ Cloud");
  console.log(`  last ran ${status.lastRunAt ? ago(status.lastRunAt) : "never"}${status.canvasCount != null ? `, read ${status.canvasCount} Canvas assignments` : ""}`);
  console.log(`  Gmail: ${status.gmailBroken ? "✗ needs signing in again" : status.gmailConnected ? "connected" : "not connected"}`);
  if (status.lastError) console.log(`  ✗ ${status.lastError}`);
  for (const [name, run] of [["Task tests", status.tests?.tasks], ["Simulated user", status.tests?.simulate]] as const) {
    if (!run) continue;
    console.log(`  ${run.passed === run.total ? "✓" : "✗"} ${name}: ${run.passed} of ${run.total} passed, ${ago(run.finishedAt)}`);
    for (const failure of run.failures) console.log(`      ${failure}`);
  }

  if (devices.length === 0) console.log("\nNo device has sent its Health log yet (it needs the cloud connected in ☰ More → 🔔 Reminders).");
  for (const device of devices.sort((a, b) => b.sentAt - a.sentAt)) {
    console.log(`\n📱 ${device.device}  (sent ${ago(device.sentAt)})`);
    console.log("  Latest from each place:");
    for (const source of SOURCES) {
      const latest = device.log.find((event) => event.source === source);
      if (latest) console.log(`    ${line(latest)}`);
    }
    const shown = showAll ? device.log : device.log.slice(0, 40);
    console.log(`  Log (${shown.length} of ${device.log.length}, newest first):`);
    for (const event of shown) console.log(`    ${line(event)}`);
  }
}

main().catch((error: unknown) => {
  console.log(`Couldn't read Health from the cloud: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
