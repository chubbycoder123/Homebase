// The simulated user (npm run simulate): a few hundred random but realistic actions in a real
// browser, at phone and laptop size, with made-up data. It remembers what it did, and after every
// action checks that the app agrees: each assignment shows once (or not at all once deleted), check-
// offs stick, the daily list matches, its folded line adds up, nothing errors, and nothing is slow.
// The same seed repeats the same run: SIM_SEED=123 npm run simulate.

import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { dateInputValue, dayFromToday, FAKE_FEED_LINK, foldLine, noteSidewaysScroll, openHomebase, openMorePanel, openTab, serveFakeCanvas, setFolded, watchErrors } from "./setup";

const STEPS = Number(process.env.SIM_STEPS ?? 150);
// An action slower than this is a warning; one slower than SLOW_FAIL_MS fails the run.
const SLOW_WARN_MS = 1_500;
const SLOW_FAIL_MS = 5_000;

// A small random number generator that repeats exactly for the same seed.
function randomFrom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)], int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)) };
}

interface Remembered {
  assignments: Map<string, { manual: boolean; done: boolean; deleted: boolean }>;
  daily: Map<string, { done: boolean }>;
  // Classes added on the Grades tab, with each category's weight and score (null: left empty).
  grades: Map<string, Map<string, { weight: number | null; score: number | null }>>;
  added: number;
}

const CANVAS = [1, 2, 3, 4, 5].map((id) => ({ id, title: `Sim Canvas ${id}`, due: dayFromToday(1 + id) }));
const TABS = [/Assignments/, /Email/, /Focus/, /Study/, /Grades/, /Weather/];
const PANELS = [/Guide/, /Theme/, /Layout/, /Simplify/, /Backup/, /Health/];

const box = (title: string, done: boolean) => `[aria-label="Mark “${title}” as ${done ? "not done" : "done"}"]`;
// A daily task by its exact name ("Sim habit 1" must not also match "Sim habit 12").
const dailyTask = (page: Page, text: string) => page.locator(".daily-tasks label").filter({ has: page.locator(".title").getByText(text, { exact: true }) });

async function onAssignments(page: Page) {
  if ((await page.getByRole("tab", { name: /Assignments/ }).getAttribute("aria-selected")) !== "true") await openTab(page, /Assignments/);
}

// The grade the Grades tab should show for a class added by hand, worked out the way a person would:
// weighted by the categories that have a weight and a score, otherwise the plain average.
function expectedGrade(categories: Map<string, { weight: number | null; score: number | null }>): string {
  const all = [...categories.values()];
  const round = (value: number) => Math.round(value * 100) / 100;
  if (all.some((c) => (c.weight ?? 0) > 0)) {
    const counted = all.filter((c) => (c.weight ?? 0) > 0 && c.score !== null);
    const total = counted.reduce((sum, c) => sum + c.weight!, 0);
    return total > 0 ? `${round(counted.reduce((sum, c) => sum + c.weight! * c.score!, 0) / total).toFixed(1)}%` : "none";
  }
  const graded = all.filter((c) => c.score !== null);
  return graded.length ? `${round(graded.reduce((sum, c) => sum + c.score!, 0) / graded.length).toFixed(1)}%` : "none";
}

async function onGrades(page: Page) {
  if ((await page.getByRole("tab", { name: /Grades/ }).getAttribute("aria-selected")) !== "true") await openTab(page, /Grades/);
}

// Every check after an action, read from the page in one go.
async function checkAgreement(page: Page, remembered: Remembered): Promise<string[]> {
  const titles = [...remembered.assignments.keys()];
  const seen = await page.evaluate(
    ({ titles: list }) => {
      const count = (label: string) => document.querySelectorAll(`[aria-label="${label}"]`).length;
      const assignments = Object.fromEntries(list.map((title) => [title, { open: count(`Mark “${title}” as done`), done: count(`Mark “${title}” as not done`) }]));
      const daily = [...document.querySelectorAll(".daily-tasks label")].map((label) => ({
        text: label.querySelector(".title")?.textContent ?? "",
        done: (label.querySelector("input") as HTMLInputElement | null)?.checked ?? false,
      }));
      const grades = Object.fromEntries(
        [...document.querySelectorAll("li.grade-class")].map((card) => [card.querySelector("h3")?.textContent ?? "", card.querySelector(".grade-overall strong")?.textContent ?? "none"]),
      );
      return { assignments, daily, grades };
    },
    { titles },
  );
  const problems: string[] = [];
  for (const [title, state] of remembered.assignments) {
    const { open, done } = seen.assignments[title];
    if (state.deleted && open + done > 0) problems.push(`“${title}” was deleted but still shows`);
    else if (!state.deleted && !state.done && (open !== 1 || done !== 0)) problems.push(`“${title}” should show once, not done (shows ${open} open, ${done} done)`);
    else if (!state.deleted && state.done && (open !== 0 || done !== 1)) problems.push(`“${title}” was checked off, so it should show once under Completed, but shows ${open} open, ${done} done`);
  }
  const expectedDaily = [...remembered.daily.entries()].map(([text, state]) => `${text}:${state.done}`).sort();
  const shownDaily = seen.daily.map((task) => `${task.text}:${task.done}`).sort();
  for (const [name, categories] of remembered.grades) {
    const shown = seen.grades[name];
    if (shown === undefined) problems.push(`Grades: “${name}” is missing`);
    else if (shown !== expectedGrade(categories)) problems.push(`Grades: “${name}” shows ${shown}, expected ${expectedGrade(categories)}`);
  }
  if (expectedDaily.join("|") !== shownDaily.join("|")) problems.push(`Daily list shows [${shownDaily.join(", ")}], expected [${expectedDaily.join(", ")}]`);
  return problems;
}

function expectedDailyLine(remembered: Remembered): string {
  const total = remembered.daily.size;
  const left = [...remembered.daily.values()].filter((task) => !task.done).length;
  return total === 0 ? "No daily tasks yet" : left === 0 ? `All ${total} done today` : `${left} of ${total} left today`;
}

function record(testInfo: TestInfo, type: string, description: string) {
  testInfo.annotations.push({ type, description });
}

test("a simulated user tries everything, in random order", async ({ page }, testInfo) => {
  test.setTimeout(Math.max(120_000, STEPS * 4_000));
  const seed = Number(process.env.SIM_SEED ?? Date.now() % 1_000_000) + (testInfo.project.name === "phone" ? 1 : 0);
  const random = randomFrom(seed);
  const errors = watchErrors(page);
  const remembered: Remembered = { assignments: new Map(), daily: new Map(), grades: new Map(), added: 0 };
  const timings: { action: string; ms: number }[] = [];

  await serveFakeCanvas(page, CANVAS);
  await openHomebase(page);
  await page.getByLabel("Your Canvas calendar feed link").fill(FAKE_FEED_LINK);
  await page.getByRole("button", { name: "Show my assignments" }).click();
  for (const item of CANVAS) remembered.assignments.set(item.title, { manual: false, done: false, deleted: false });
  await expect(page.locator("#assignments-soon")).toContainText("Sim Canvas 5");

  const live = (manualOnly = false) =>
    [...remembered.assignments.entries()].filter(([, state]) => !state.deleted && !state.done && (!manualOnly || state.manual)).map(([title]) => title);

  // Each action does one thing a person would, and waits for the app to show it.
  const actions: { name: string; weight: number; run: () => Promise<string | null> }[] = [
    {
      name: "add an assignment",
      weight: 3,
      run: async () => {
        await onAssignments(page);
        const title = `Sim task ${++remembered.added}`;
        await page.getByRole("button", { name: "+ Add assignment" }).click();
        await page.getByLabel("Name", { exact: true }).fill(title);
        await page.getByLabel("Due date").fill(dateInputValue(dayFromToday(2 + Math.floor(random.next() * 5))));
        await page.locator("form").getByRole("button", { name: "Add assignment", exact: true }).click();
        await expect(page.locator(box(title, false))).toHaveCount(1);
        remembered.assignments.set(title, { manual: true, done: false, deleted: false });
        return title;
      },
    },
    {
      name: "check off an assignment",
      weight: 3,
      run: async () => {
        const choices = live();
        if (choices.length === 0) return null;
        const title = random.pick(choices);
        await onAssignments(page);
        await page.locator(box(title, false)).click();
        await expect(page.locator(box(title, false))).toHaveCount(0);
        remembered.assignments.get(title)!.done = true;
        return title;
      },
    },
    {
      name: "delete an added assignment",
      weight: 1,
      run: async () => {
        const choices = live(true);
        if (choices.length === 0) return null;
        const title = random.pick(choices);
        await onAssignments(page);
        await page.getByRole("button", { name: `Delete “${title}”` }).click();
        await expect(page.locator(box(title, false))).toHaveCount(0);
        remembered.assignments.get(title)!.deleted = true;
        return title;
      },
    },
    {
      name: "add a daily task",
      weight: 2,
      run: async () => {
        await onAssignments(page);
        const text = `Sim habit ${++remembered.added}`;
        await setFolded(page, "Daily tasks", false);
        const input = page.getByLabel("New daily task");
        await input.fill(text);
        await input.press("Enter");
        await expect(dailyTask(page, text)).toHaveCount(1);
        remembered.daily.set(text, { done: false });
        return text;
      },
    },
    {
      name: "tick a daily task",
      weight: 2,
      run: async () => {
        const choices = [...remembered.daily.entries()].filter(([, state]) => !state.done).map(([text]) => text);
        if (choices.length === 0) return null;
        const text = random.pick(choices);
        await onAssignments(page);
        await setFolded(page, "Daily tasks", false);
        await dailyTask(page, text).getByRole("checkbox").check();
        remembered.daily.get(text)!.done = true;
        return text;
      },
    },
    {
      name: "remove a daily task",
      weight: 1,
      run: async () => {
        if (remembered.daily.size === 0) return null;
        const text = random.pick([...remembered.daily.keys()]);
        await onAssignments(page);
        await setFolded(page, "Daily tasks", false);
        await page.getByRole("button", { name: `Remove “${text}” from your daily list` }).click();
        await expect(dailyTask(page, text)).toHaveCount(0);
        remembered.daily.delete(text);
        return text;
      },
    },
    {
      name: "fold Daily tasks and read its line",
      weight: 1,
      run: async () => {
        await onAssignments(page);
        await setFolded(page, "Daily tasks", true);
        await expect(foldLine(page, "Daily tasks")).toHaveText(expectedDailyLine(remembered));
        return expectedDailyLine(remembered);
      },
    },
    {
      name: "switch tabs",
      weight: 3,
      run: async () => {
        const tab = random.pick(TABS);
        await openTab(page, tab);
        await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
        return tab.source;
      },
    },
    {
      name: "open and close a ☰ More panel",
      weight: 2,
      run: async () => {
        const panel = random.pick(PANELS);
        await openMorePanel(page, panel);
        const done = page.locator(".theme-editor").getByRole("button", { name: "Done" }).first();
        await done.click();
        await expect(page.locator(".theme-editor")).toHaveCount(0);
        return panel.source;
      },
    },
    {
      name: "search for something",
      weight: 2,
      run: async () => {
        const known = [...remembered.assignments.entries()].filter(([, state]) => !state.deleted).map(([title]) => title);
        const title = random.pick(known);
        await page.getByRole("heading", { name: "Homebase" }).click();
        await page.keyboard.press("/");
        await page.getByRole("searchbox").fill(title);
        await expect(page.getByRole("option").filter({ hasText: title }).first()).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("searchbox")).toHaveCount(0);
        return title;
      },
    },
    {
      name: "add a class on the Grades tab",
      weight: 1,
      run: async () => {
        if (remembered.grades.size >= 4) return null;
        await onGrades(page);
        const name = `Sim class ${++remembered.added}`;
        await page.getByLabel("Class name").fill(name);
        await page.getByRole("button", { name: "Add class" }).click();
        remembered.grades.set(name, new Map());
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
        return name;
      },
    },
    {
      name: "add a grade category and type numbers, some out of range",
      weight: 2,
      run: async () => {
        if (remembered.grades.size === 0) return null;
        await onGrades(page);
        const name = random.pick([...remembered.grades.keys()]);
        const categories = remembered.grades.get(name)!;
        const card = page.locator("li.grade-class", { has: page.getByRole("heading", { name, exact: true }) });
        const category = `Cat ${++remembered.added}`;
        await card.getByLabel(`New category for ${name}`).fill(category);
        await card.getByRole("button", { name: "+ Add category" }).click();
        await expect(card.getByLabel(`Weight of ${category}`)).toBeVisible();
        // Mostly sensible numbers, sometimes nonsense the app must refuse (not saved).
        const pickNumber = (max: number) => random.pick([String(random.int(0, max)), String(random.int(0, max)), "", "-5", String(max + 50)]);
        const weight = pickNumber(100);
        const score = pickNumber(120);
        await card.getByLabel(`Weight of ${category}`).fill(weight);
        await card.getByLabel(`Your score in ${category}`).fill(score);
        const valid = (text: string, max: number) => (text !== "" && Number(text) >= 0 && Number(text) <= max ? Number(text) : null);
        categories.set(category, { weight: valid(weight, 100), score: valid(score, 150) });
        return `${name}: ${category} weight "${weight}" score "${score}"`;
      },
    },
    {
      name: "reload the page",
      weight: 1,
      run: async () => {
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.getByRole("heading", { name: "Homebase" }).waitFor();
        // Canvas has loaded again once the Today line replaces "Checking what's due…"; the usual
        // checks after each action then compare everything with what was done before the reload.
        await expect(page.locator("nav.today-summary")).toBeVisible();
        return "";
      },
    },
  ];
  const weighted = actions.flatMap((action) => Array<typeof action>(action.weight).fill(action));

  for (let step = 1; step <= STEPS; step++) {
    const action = random.pick(weighted);
    const started = Date.now();
    let target: string | null;
    try {
      target = await action.run();
    } catch (error) {
      throw new Error(`Step ${step} (${action.name}) failed (seed ${seed}): ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    }
    const ms = Date.now() - started;
    if (target === null) continue;
    const label = `${action.name}${target ? ` (${target})` : ""}`;
    timings.push({ action: label, ms });
    if (ms > SLOW_FAIL_MS) throw new Error(`Step ${step}: ${label} took ${ms} ms (seed ${seed})`);
    const problems = await checkAgreement(page, remembered);
    if (errors.length > 0) problems.push(...errors.splice(0));
    if (problems.length > 0) throw new Error(`Step ${step}, after ${label} (seed ${seed}): ${problems.join("; ")}`);
  }

  await noteSidewaysScroll(page, testInfo, "after the run");
  const slowest = [...timings].sort((a, b) => b.ms - a.ms)[0];
  for (const slow of timings.filter((timing) => timing.ms > SLOW_WARN_MS).slice(0, 5)) record(testInfo, "warning", `${testInfo.project.name}: slow: ${slow.action} took ${slow.ms} ms`);
  const gradeCategories = [...remembered.grades.values()].reduce((sum, categories) => sum + categories.size, 0);
  record(testInfo, "detail", `${testInfo.project.name}: ${timings.length} actions (${remembered.grades.size} grade classes, ${gradeCategories} categories), slowest ${slowest ? `${slowest.ms} ms (${slowest.action})` : "none"}, seed ${seed}`);
});
