// Screenshots after changes, compared with saved pictures, so a change that breaks how a screen
// looks (overlapping text, a lost color, a button pushed off screen) fails even when every word is
// still there. The clock is pinned to one morning and the weather is blocked, so the pictures only
// change when the app's look does.
//
// After a deliberate change to how these screens look, save new pictures with:
//   npx playwright test --config playwright.config.ts looks --update-snapshots

import { expect, test as base } from "@playwright/test";
import { FAKE_FEED_LINK, openHomebase, openMorePanel, serveFakeCanvas, watchErrors } from "./setup";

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

// Wednesday, November 11, 2026, 9 AM in Champaign.
const MORNING = new Date("2026-11-11T09:00:00-06:00");
const at = (days: number, hour: number) => new Date(MORNING.getTime() + days * 86_400_000 + (hour - 9) * 3_600_000);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MORNING);
  await page.route(/open-meteo\.com/, (route) => route.abort());
  await serveFakeCanvas(page, [
    { id: 1, title: "Problem set 9", due: at(0, 23) },
    { id: 2, title: "Lab report 4", due: at(1, 17), course: "chem_203_120268_1" },
    { id: 3, title: "Essay draft", due: at(4, 12), course: "rhet_105_120268_1" },
  ]);
  await openHomebase(page);
  await page.getByLabel("Your Canvas calendar feed link").fill(FAKE_FEED_LINK);
  await page.getByRole("button", { name: "Show my assignments" }).click();
  await expect(page.locator("#assignments-soon")).toContainText("Essay draft");
});

const options = { maxDiffPixelRatio: 0.01, animations: "disabled" as const };

test("the assignment list looks right, before and after checking one off", async ({ page }) => {
  const list = page.locator("#assignments-soon");
  await expect(list).toHaveScreenshot("assignments.png", options);
  await page.locator('[aria-label="Mark “Lab report 4” as done"]').click();
  await expect(page.locator('[aria-label="Mark “Lab report 4” as not done"]')).toHaveCount(1);
  await expect(list).toHaveScreenshot("assignments-one-done.png", options);
});

test("the whole screen looks right in light and dark", async ({ page }) => {
  await expect(page).toHaveScreenshot("screen-light.png", options);
  await openMorePanel(page, /Theme/);
  await page.getByRole("radio", { name: "Always dark" }).check();
  await page.getByRole("button", { name: "Done" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await expect(page).toHaveScreenshot("screen-dark.png", options);
});
