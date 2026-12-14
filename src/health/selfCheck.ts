// The daily self-check: the first time the app opens each day (on each device), it looks over what's
// saved for problems the screens would hide, like a damaged list the app quietly skips, something
// saved twice, or storage running out, and writes the result to ☰ More → 🩺 Health (2026-11-11).

import { loadDailyList, loadDecks, loadManualAssignments, readSaved, SAVED_KEYS } from "../storage";
import { savedKey } from "../guest";
import { recordHealth } from "./store";

const LAST_CHECK_KEY = "healthSelfCheckDay";
// Saved as plain text, not JSON.
const PLAIN_TEXT_KEYS = new Set(["themePhoto", "focusCustomTask", "assignmentGrouping", "canvasFeedUrl"]);
// Browsers allow about 5 MB per site; past this, saving may start to fail.
export const STORAGE_WARN_CHARACTERS = 4_000_000;
export const SELF_CHECK_PREFIX = "Daily self-check";

export interface SelfCheckResult {
  checks: number;
  problems: string[];
}

function rawList(key: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(readSaved(key) ?? "null");
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function duplicates(ids: string[]): number {
  return ids.length - new Set(ids).size;
}

export function runSelfCheck(): SelfCheckResult {
  const problems: string[] = [];
  let checks = 0;

  // 1. Every saved list and setting can be read.
  checks++;
  for (const key of SAVED_KEYS) {
    const value = readSaved(key);
    if (value === null || PLAIN_TEXT_KEYS.has(key)) continue;
    try {
      JSON.parse(value);
    } catch {
      problems.push(`Saved “${key}” is damaged, so the app is ignoring it. Restore a backup (☰ More → 💾 Backup) if something is missing.`);
    }
  }

  // 2. Nothing saved is quietly skipped because part of it is broken.
  checks++;
  const manualRaw = rawList("manualAssignments");
  const manual = loadManualAssignments();
  if (manualRaw && manualRaw.length > manual.length) problems.push(`${manualRaw.length - manual.length} added assignment(s) couldn't be read and aren't showing.`);
  const decksRaw = rawList("flashcardDecks");
  const decks = loadDecks();
  if (decksRaw && decksRaw.length > decks.length) problems.push(`${decksRaw.length - decks.length} flashcard deck(s) couldn't be read and aren't showing.`);
  const dailySaved = readSaved("dailyList");
  const daily = loadDailyList();
  if (dailySaved && dailySaved !== "null" && daily.tasks.length === 0 && /"tasks":\[\{/.test(dailySaved)) problems.push("The daily task list couldn't be read, so it shows empty.");

  // 3. Nothing is saved twice.
  checks++;
  const twice = [
    [duplicates(manual.map((item) => item.id)), "added assignment"],
    [duplicates(decks.map((deck) => deck.id)), "flashcard deck"],
    [duplicates(daily.tasks.map((task) => task.id)), "daily task"],
  ] as const;
  for (const [count, what] of twice) if (count > 0) problems.push(`${count} ${what}(s) saved twice.`);

  // 4. There's room left to save.
  checks++;
  let used = 0;
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index) ?? "";
      used += key.length + (localStorage.getItem(key)?.length ?? 0);
    }
  } catch {
    // Without storage there's nothing to measure.
  }
  if (used > STORAGE_WARN_CHARACTERS) problems.push(`Saved data is ${(used / 1_000_000).toFixed(1)} MB of about 5 MB. A smaller photo background (☰ More → 🎨 Theme) frees the most room.`);

  return { checks, problems };
}

function today(now: Date): string {
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

// Runs the check if it hasn't run today on this device, and records the result in 🩺 Health.
export function selfCheckOncePerDay(now: Date = new Date()): SelfCheckResult | null {
  try {
    if (localStorage.getItem(savedKey(LAST_CHECK_KEY)) === today(now)) return null;
    localStorage.setItem(savedKey(LAST_CHECK_KEY), today(now));
  } catch {
    return null;
  }
  const result = runSelfCheck();
  if (result.problems.length === 0) recordHealth("app", "ok", `${SELF_CHECK_PREFIX}: all clear (${result.checks} checks)`);
  else recordHealth("app", "warn", `${SELF_CHECK_PREFIX}: ${result.problems.join(" ")}`);
  return result;
}
