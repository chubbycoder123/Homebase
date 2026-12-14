// A whole semester of data at once (npm run tasks): 600 Canvas assignments in 15 classes and 40
// flashcard decks. Checks that the counts stay right and the app stays quick while 100 assignments
// are checked off one after another, and that Search and switching tabs stay quick too.
// Times are measured inside the browser, from the click until the next frame is drawn.

import { expect, test as base } from "@playwright/test";
import { FAKE_FEED_LINK, openHomebase, openTab, serveFakeCanvas, watchErrors } from "./setup";

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors = watchErrors(page);
      await use(errors);
      expect(errors, "errors on the page").toEqual([]);
    },
    { auto: true },
  ],
});

// Wednesday, November 11, 2026, 9 AM in Champaign. Pinned so the counts below are exact.
const MORNING = new Date("2026-11-11T09:00:00-06:00");
const ASSIGNMENTS = 600;
const CLASSES = 15;
const DECKS = 40;
const CHECK_OFFS = 100;
// A click should feel instant: typically within this, and none slower than a second. (Alone, a
// check-off takes about 65 ms here; with the other tests running at once, about 165 ms.)
const QUICK_MS = 300;
const NEVER_MS = 1000;

// 5 a day for 120 days, starting tomorrow at 11 PM, spread over the classes.
const semester = Array.from({ length: ASSIGNMENTS }, (_, index) => ({
  id: 10_000 + index,
  title: `Big HW ${index + 1}`,
  due: new Date(MORNING.getTime() + (Math.floor(index / 5) + 1) * 86_400_000 + 14 * 3_600_000),
  course: `class_${100 + (index % CLASSES)}_120268_1`,
}));

const decks = Array.from({ length: DECKS }, (_, index) => ({
  id: `deck-${index}`,
  name: `Deck ${index + 1}`,
  createdAt: MORNING.getTime(),
  cards: Array.from({ length: 25 }, (_, card) => ({ term: `Term ${index}-${card}`, definition: `Meaning ${index}-${card}` })),
}));

declare global {
  function timeUntilDrawn(action: () => void): Promise<number>;
  function typeInto(input: HTMLInputElement, value: string): void;
}

const percentile = (times: number[], share: number) => [...times].sort((a, b) => a - b)[Math.min(times.length - 1, Math.floor(times.length * share))];

test("600 assignments and 40 decks: counts stay right and clicks stay quick", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(MORNING);
  await page.route(/open-meteo\.com/, (route) => route.abort());
  await page.addInitScript(() => {
    // Times an action until the browser has drawn its result (two frames later).
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    Object.assign(window, {
      timeUntilDrawn: async (action: () => void) => {
        const started = performance.now();
        action();
        await frame();
        return Math.round(performance.now() - started);
      },
      // Types into a React box the way a keystroke does.
      typeInto: (input: HTMLInputElement, value: string) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      },
    });
  });
  await page.addInitScript((saved) => {
    if (!localStorage.getItem("flashcardDecks")) localStorage.setItem("flashcardDecks", saved);
  }, JSON.stringify(decks));
  await serveFakeCanvas(page, semester);

  await openHomebase(page);
  await page.getByLabel("Your Canvas calendar feed link").fill(FAKE_FEED_LINK);
  const loadStarted = Date.now();
  await page.getByRole("button", { name: "Show my assignments" }).click();
  const later = page.locator("#assignments-later");
  await expect(later).toContainText(`Big HW ${ASSIGNMENTS}`, { timeout: 20_000 });
  const loadMs = Date.now() - loadStarted;

  // Tomorrow through 7 days out: 6 days × 5 a day. The rest are Later.
  const soonCount = page.locator("#assignments-soon h2 .count");
  await expect(soonCount).toHaveText("30");
  await expect(page.locator("#assignments-soon li")).toHaveCount(30);
  await expect(later.locator("li")).toHaveCount(ASSIGNMENTS - 30);

  // Check off 100, one at a time, timing each inside the browser.
  const times: number[] = await page.evaluate(async (count) => {
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const measured: number[] = [];
    for (let i = 0; i < count; i++) {
      const box = document.querySelector<HTMLInputElement>('#assignments-later input[aria-label^="Mark “Big HW"][aria-label$="as done"]');
      if (!box) throw new Error(`Ran out of assignments to check off after ${i}`);
      const label = box.getAttribute("aria-label")!.replace("as done", "as not done");
      const started = performance.now();
      box.click();
      await frame();
      if (![...document.querySelectorAll("[aria-label]")].some((element) => element.getAttribute("aria-label") === label)) {
        throw new Error(`“${label}” didn't show as done`);
      }
      measured.push(performance.now() - started);
    }
    return measured;
  }, CHECK_OFFS);

  await expect(page.getByText(`Completed (${CHECK_OFFS})`)).toBeVisible();
  await expect(later.locator("li")).toHaveCount(ASSIGNMENTS - 30 - CHECK_OFFS);
  await expect(soonCount).toHaveText("30");
  // Nothing was checked off twice or lost: every assignment is in exactly one list.
  const everyTitle = await page.locator("#assignments-soon li, #assignments-later li, details.completed li").allTextContents();
  const numbers = everyTitle.map((text) => text.match(/Big HW (\d+)/)?.[1]).filter(Boolean);
  expect(new Set(numbers).size).toBe(ASSIGNMENTS);
  expect(numbers).toHaveLength(ASSIGNMENTS);

  // Search through all of it: typing the last letter until the results are drawn.
  await page.getByRole("button", { name: /Search/ }).click();
  await page.getByRole("searchbox", { name: "Search everything" }).fill("Big HW 59");
  const searchMs = await page.evaluate(() => timeUntilDrawn(() => typeInto(document.querySelector<HTMLInputElement>(".search-input")!, "Big HW 599")));
  await expect(page.getByRole("option", { name: /Big HW 599/ }).first()).toBeVisible();
  await page.keyboard.press("Escape");

  // The Study tab with 40 decks.
  const studyMs = await page.evaluate(() => timeUntilDrawn(() => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => /Study/.test(tab.textContent ?? ""))!.click()));
  await expect(page.locator(".deck")).toHaveCount(DECKS);

  // After a reload, everything is still checked off.
  await page.reload({ waitUntil: "domcontentloaded" });
  await openTab(page, /Assignments/);
  await expect(page.getByText(`Completed (${CHECK_OFFS})`)).toBeVisible({ timeout: 20_000 });

  const typical = percentile(times, 0.5);
  const nearlyAll = percentile(times, 0.95);
  const slowest = Math.max(...times);
  testInfo.annotations.push({
    type: "detail",
    description: `${testInfo.project.name}: 600 assignments loaded in ${loadMs} ms; check-offs typically ${Math.round(typical)} ms, 95% within ${Math.round(nearlyAll)} ms, slowest ${Math.round(slowest)} ms; search ${searchMs} ms; Study tab ${studyMs} ms`,
  });
  expect(typical, "typical check-off (ms)").toBeLessThan(QUICK_MS);
  expect(slowest, "slowest check-off (ms)").toBeLessThan(NEVER_MS);
  expect(searchMs, "search (ms)").toBeLessThan(QUICK_MS);
  expect(studyMs, "Study tab (ms)").toBeLessThan(NEVER_MS);
});
