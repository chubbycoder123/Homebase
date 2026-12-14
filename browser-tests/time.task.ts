// One evening with the app left open, on a fake clock moved forward in a real browser (npm run
// tasks): a due time passing, a focus session ending, flashcards coming due at midnight, and the
// daily list starting over. Each check happens without reloading, the way the app stays open on a
// laptop overnight.

import { expect, test as base } from "@playwright/test";
import { FAKE_FEED_LINK, foldLine, openHomebase, openTab, serveFakeCanvas, setFolded, watchErrors } from "./setup";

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

const MINUTE = 60_000;
// Wednesday, November 11, 2026, 10:50 PM in Champaign.
const EVENING = new Date("2026-11-11T22:50:00-06:00");

test("due times, a focus session, flashcards, and the daily list all keep up overnight", async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install({ time: EVENING });
  await page.route(/open-meteo\.com/, (route) => route.abort());
  await serveFakeCanvas(page, [
    { id: 1, title: "Night homework", due: new Date("2026-11-11T23:00:00-06:00") },
    { id: 2, title: "Morning quiz", due: new Date("2026-11-12T10:00:00-06:00"), course: "chem_203_120268_1" },
  ]);
  await openHomebase(page);
  await page.getByLabel("Your Canvas calendar feed link").fill(FAKE_FEED_LINK);
  await page.getByRole("button", { name: "Show my assignments" }).click();
  const summary = page.locator("nav.today-summary");
  await expect(summary).toContainText("1 due today");

  // 11:01 PM: the homework's due time has passed.
  await page.clock.runFor(11 * MINUTE);
  await expect(summary).toContainText("1 overdue");
  await expect(summary).toContainText("Nothing else due today");

  await setFolded(page, "Daily tasks", false);
  await page.getByLabel("New daily task").fill("Stretch");
  await page.getByLabel("New daily task").press("Enter");
  await page.locator(".daily-tasks label", { hasText: "Stretch" }).getByRole("checkbox").check();
  await setFolded(page, "Daily tasks", true);
  await expect(foldLine(page, "Daily tasks")).toHaveText("All 1 done today");

  // A 25-minute focus session ends on its own and is counted.
  await openTab(page, /Focus/);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.runFor(25 * MINUTE + 5_000);
  await expect(page.getByText(/Sessions completed: 1/)).toBeVisible();

  // Flashcards studied tonight come back tomorrow.
  await openTab(page, /Study/);
  await page.getByLabel("Make flashcards from your notes").fill("Mitosis: cell division\nMeiosis: division into gametes");
  await page.getByRole("button", { name: "Make flashcards" }).click();
  await page.getByLabel("Deck name").fill("Bio deck");
  await page.getByRole("button", { name: "Save deck" }).click();
  const deck = page.locator(".deck", { hasText: "Bio deck" });
  await deck.getByRole("button", { name: /^Study/ }).click();
  for (let card = 0; card < 2; card++) {
    await page.locator(".flashcard").first().click();
    await page.getByRole("button", { name: "Got it" }).click();
  }
  await expect(page.getByText("All 2 cards done for now!")).toBeVisible();
  await page.getByRole("button", { name: /Back|Done/ }).first().click();
  await expect(deck).toContainText("all caught up");

  // Past midnight, still on the Study tab: the cards are due again.
  await page.clock.runFor(40 * MINUTE);
  await expect(deck).toContainText("2 due today");

  // Thursday: the quiz is due today, the homework is still overdue, and the daily list starts over.
  await openTab(page, /Assignments/);
  await expect(summary).toContainText("1 overdue");
  await expect(summary).toContainText("1 due today");
  await expect(foldLine(page, "Daily tasks")).toHaveText("1 of 1 left today");
  await openTab(page, /Focus/);
  await expect(foldLine(page, "Focus stats")).toHaveText("No focus time yet today");
});
