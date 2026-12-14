// Runs the browser tests and sends a short summary to the cloud worker, so ☰ More → 🩺 Health shows
// it on every device. (Run with Node, which reads TypeScript directly.)
//
//   npm run tasks      the 6 everyday tasks, at phone and laptop size
//   npm run simulate   the simulated user
//   npm run daily      both, at most once a day (the laptop's scheduled task runs this at sign-in
//                      and when it wakes; see browser-tests/README.md)
//
// To send results, .env needs HOMEBASE_CLOUD_LINK=<the link code from ☰ More → 🔔 Reminders →
// Link another device>. It's as private as a password: .env is never committed, and this script
// never prints it.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readCloudLink } from "./cloudLink.ts";

type Kind = "tasks" | "simulate";

const CONFIGS: Record<Kind, string> = { tasks: "playwright.config.ts", simulate: "playwright.sim.config.ts" };
const NAMES: Record<Kind, string> = { tasks: "Task tests", simulate: "Simulated user" };
const LAST_DAILY_FILE = join("test-reports", "last-daily.txt");

async function sendToHealth(kind: Kind): Promise<void> {
  const file = join("test-reports", kind, "summary.json");
  if (!existsSync(file)) {
    console.log(`${NAMES[kind]}: no summary was written, so nothing was sent to Health.`);
    return;
  }
  const cloud = readCloudLink();
  if (!cloud) {
    console.log(`${NAMES[kind]}: not sent to Health. Add HOMEBASE_CLOUD_LINK to .env (see browser-tests/README.md).`);
    return;
  }
  try {
    const response = await fetch(`${cloud.url}/test-results`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cloud.key}`, "Content-Type": "application/json" },
      body: readFileSync(file, "utf8"),
    });
    console.log(response.ok ? `${NAMES[kind]}: sent to 🩺 Health.` : `${NAMES[kind]}: the cloud refused the result (${response.status}).`);
  } catch {
    console.log(`${NAMES[kind]}: couldn't reach the cloud, so Health still shows the last result.`);
  }
}

// The test browser lives inside the project (node_modules), not the user's AppData: programs that
// save to AppData can each see a different copy of it on Windows, and the scheduled task couldn't
// find one installed from the Claude app (2026-11-11).
process.env.PLAYWRIGHT_BROWSERS_PATH = "0";

// One command line for Windows' shell (npx is a .cmd there); every argument here is fixed text.
function npx(args: string): number | null {
  return spawnSync(`npx ${args}`, { stdio: "inherit", shell: true }).status;
}

function runPlaywright(kind: Kind): boolean {
  return npx(`playwright test --config ${CONFIGS[kind]}`) === 0;
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

async function main(): Promise<number> {
  const [what, flag] = process.argv.slice(2);
  const kinds: Kind[] = what === "daily" ? ["tasks", "simulate"] : what === "tasks" || what === "simulate" ? [what] : [];
  if (kinds.length === 0) {
    console.log("Use: node browser-tests/run.ts tasks | simulate | daily [--once-a-day]");
    return 2;
  }
  if (flag === "--once-a-day") {
    if (existsSync(LAST_DAILY_FILE) && readFileSync(LAST_DAILY_FILE, "utf8").trim() === today()) {
      console.log("Already ran today.");
      return 0;
    }
    // Written before running, so a failing run isn't repeated all day.
    mkdirSync("test-reports", { recursive: true });
    writeFileSync(LAST_DAILY_FILE, today());
  }
  // Downloads the test browsers the first time (the full one loads the extension) (quick when it's already there).
  if (npx("playwright install chromium chromium-headless-shell") !== 0) {
    console.log("Couldn't install the test browser. Check the internet connection and try again.");
    return 1;
  }
  let allPassed = true;
  for (const kind of kinds) {
    const passed = runPlaywright(kind);
    allPassed &&= passed;
    await sendToHealth(kind);
  }
  return allPassed ? 0 : 1;
}

process.exitCode = await main();
