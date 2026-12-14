// The everyday tasks, start to finish, in a real browser at phone and laptop size (npm run tasks).
// Each test starts with an empty browser, like a first visit, and checks what the app shows. After
// each one: no errors, and a warning if the page scrolls sideways.

import { expect, test as base } from "@playwright/test";
import { dateInputValue, dayFromToday, FAKE_FEED_LINK, foldLine, noteSidewaysScroll, openHomebase, openMorePanel, openTab, serveFakeCanvas, setFolded, watchErrors } from "./setup";

// Runs around every test (auto), even ones that never mention it.
const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use, testInfo) => {
      const errors = watchErrors(page);
      await use(errors);
      await noteSidewaysScroll(page, testInfo, testInfo.title);
      expect(errors, "errors on the page").toEqual([]);
    },
    { auto: true },
  ],
});

const doneBox = (title: string, done: boolean) => `[aria-label="Mark “${title}” as ${done ? "not done" : "done"}"]`;

test("paste a Canvas link and see the assignments", async ({ page }) => {
  await serveFakeCanvas(page, [
    { id: 1, title: "Browser HW 1", due: dayFromToday(1) },
    { id: 2, title: "Browser Lab 2", due: dayFromToday(3), course: "chem_203_120268_1" },
  ]);
  await openHomebase(page);
  await expect(page.getByText(/Connect Canvas to see every assignment/)).toBeVisible();
  await page.getByLabel("Your Canvas calendar feed link").fill(FAKE_FEED_LINK);
  await page.getByRole("button", { name: "Show my assignments" }).click();
  await expect(page.locator("#assignments-soon")).toContainText("Browser HW 1");
  await expect(page.locator("#assignments-soon")).toContainText("Browser Lab 2");
  // 🩺 Health shows that Canvas loaded, and how long it took.
  await openMorePanel(page, /Health/);
  await expect(page.locator(".health-row", { hasText: "Canvas" }).first()).toContainText(/Loaded 2 assignments · just now · took [\d.]+ (ms|s)/);
});

test("add an assignment, check it off, and it stays checked off after a reload", async ({ page }) => {
  await openHomebase(page);
  await page.getByRole("button", { name: "+ Add assignment" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Browser essay");
  await page.getByLabel("Due date").fill(dateInputValue(dayFromToday(2)));
  await page.locator("form").getByRole("button", { name: "Add assignment", exact: true }).click();
  await expect(page.locator(doneBox("Browser essay", false))).toHaveCount(1);
  await page.locator(doneBox("Browser essay", false)).click();
  await expect(page.locator(doneBox("Browser essay", true))).toHaveCount(1);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(doneBox("Browser essay", true))).toHaveCount(1);
  await expect(page.locator(doneBox("Browser essay", false))).toHaveCount(0);
  await expect(page.getByText("Completed (1)")).toBeVisible();
});

test("add a daily task, tick it, and the folded Daily tasks line keeps up", async ({ page }) => {
  await openHomebase(page);
  // Daily tasks starts folded for a new user; its one line shows only while folded.
  await expect(foldLine(page, "Daily tasks")).toHaveText("No daily tasks yet");
  await setFolded(page, "Daily tasks", false);
  const box = page.getByLabel("New daily task");
  await box.fill("Stretch");
  await box.press("Enter");
  await setFolded(page, "Daily tasks", true);
  await expect(foldLine(page, "Daily tasks")).toHaveText("1 of 1 left today");
  await setFolded(page, "Daily tasks", false);
  await page.locator(".daily-tasks label", { hasText: "Stretch" }).getByRole("checkbox").check();
  await setFolded(page, "Daily tasks", true);
  await expect(foldLine(page, "Daily tasks")).toHaveText("All 1 done today");
});

test("make flashcards from notes and study them", async ({ page }) => {
  await openHomebase(page);
  await openTab(page, /Study/);
  await page.getByLabel("Make flashcards from your notes").fill("Derivative: the rate of change\nIntegral: the area under a curve");
  await page.getByRole("button", { name: "Make flashcards" }).click();
  await page.getByLabel("Deck name").fill("Browser deck");
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByText("Saved “Browser deck” with 2 cards.")).toBeVisible();
  await page.locator(".deck", { hasText: "Browser deck" }).getByRole("button", { name: /^Study/ }).click();
  for (let card = 0; card < 2; card++) {
    await page.locator(".flashcard").first().click();
    await expect(page.locator(".flashcard-side").first()).toHaveText("Definition");
    await page.getByRole("button", { name: "Got it" }).click();
  }
  await expect(page.getByText("All 2 cards done for now!")).toBeVisible();
});

test("hide Daily tasks in Simplify and bring it back", async ({ page }) => {
  await openHomebase(page);
  await setFolded(page, "Daily tasks", false);
  await expect(page.getByLabel("New daily task")).toBeVisible();
  await openMorePanel(page, /Simplify/);
  const dailySwitch = page.locator(".simplify-list").getByRole("checkbox", { name: "Daily tasks" });
  await dailySwitch.uncheck();
  await expect(page.getByLabel("New daily task")).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("New daily task")).toHaveCount(0);
  await openMorePanel(page, /Simplify/);
  await page.locator(".simplify-list").getByRole("checkbox", { name: "Daily tasks" }).check();
  await expect(page.getByLabel("New daily task")).toBeVisible();
});

test("switch to dark mode and it stays dark after a reload", async ({ page }) => {
  await openHomebase(page);
  await openMorePanel(page, /Theme/);
  await page.getByRole("radio", { name: "Always dark" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
});
