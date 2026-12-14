// Search, keyboard shortcuts, and backup and restore, in a real browser at phone and laptop size
// (npm run tasks). Each test starts with an empty browser, like a first visit.

import { expect, test as base } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dateInputValue, dayFromToday, noteSidewaysScroll, openHomebase, openMorePanel, openTab, watchErrors } from "./setup";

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

async function addAssignment(page: import("@playwright/test").Page, name: string, daysAway: number): Promise<void> {
  await page.getByRole("button", { name: "+ Add assignment" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Due date").fill(dateInputValue(dayFromToday(daysAway)));
  await page.locator("form").getByRole("button", { name: "Add assignment", exact: true }).click();
  await expect(page.getByText(name).first()).toBeVisible();
}

test("search finds an assignment and a flashcard deck, and opens the right tab", async ({ page }) => {
  await openHomebase(page);
  await addAssignment(page, "Quantum worksheet", 2);
  await openTab(page, /Study/);
  await page.getByLabel("Make flashcards from your notes").fill("Quantum: a small amount\nPhoton: a particle of light");
  await page.getByRole("button", { name: "Make flashcards" }).click();
  await page.getByLabel("Deck name").fill("Quantum deck");
  await page.getByRole("button", { name: "Save deck" }).click();
  await openTab(page, /Assignments/);

  await page.getByRole("button", { name: /Search/ }).click();
  const search = page.getByRole("dialog", { name: "Search everything" });
  await search.getByRole("searchbox", { name: "Search everything" }).fill("quantum");
  await expect(search.getByRole("option", { name: /Quantum worksheet/ })).toBeVisible();
  await expect(search.getByRole("option", { name: /Quantum deck/ }).first()).toBeVisible();

  await search.getByRole("searchbox").fill("zzzz nothing");
  await expect(search.getByText(/Nothing found for “zzzz nothing”/)).toBeVisible();

  await search.getByRole("searchbox").fill("quantum deck");
  await search.getByRole("option", { name: /Quantum deck/ }).first().click();
  await expect(search).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /Study/ })).toHaveAttribute("aria-selected", "true");
});

test("keyboard shortcuts switch tabs, open Search and Add, and Escape closes", async ({ page }) => {
  await openHomebase(page);
  await page.locator("body").press("?");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toHaveCount(0);

  const tabs = page.getByRole("tab");
  await page.keyboard.press("2");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("a");
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  // Typing in a box never triggers a shortcut.
  await page.keyboard.type("a2/");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("a2/");
  await expect(page.getByRole("dialog", { name: "Search everything" })).toHaveCount(0);

  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("/");
  await expect(page.getByRole("dialog", { name: "Search everything" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Search everything" })).toHaveCount(0);
});

test("download a backup, lose everything, and restore it", async ({ page }, testInfo) => {
  await openHomebase(page);
  await addAssignment(page, "Backup essay", 3);

  await openMorePanel(page, /Backup/);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download backup" }).click();
  const download = await downloading;
  const file = testInfo.outputPath("backup.json");
  await download.saveAs(file);
  expect(readFileSync(file, "utf8")).toContain("Backup essay");
  await expect(page.locator(".backup-panel").getByRole("status")).toContainText("Saved");

  // Like clearing browser data.
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("Backup essay")).toHaveCount(0);

  await openMorePanel(page, /Backup/);
  await page.getByLabel("Choose a backup file").setInputFiles(file);
  await expect(page.getByText(/Backup from/)).toContainText("1 added assignment");
  await page.getByRole("button", { name: "Restore this backup" }).click();
  await expect(page.getByText("Backup essay").first()).toBeVisible({ timeout: 10_000 });

  // A file that isn't a backup changes nothing and says why.
  await openMorePanel(page, /Backup/);
  await page.getByLabel("Choose a backup file").setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from("{\"hello\": 1}") });
  await expect(page.locator(".backup-panel").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore this backup" })).toHaveCount(0);
});
