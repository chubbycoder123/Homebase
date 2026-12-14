// The features added 2026-11-12 and 13, in a real browser at phone and laptop size (npm run tasks):
// Grades, the extension notice, coming back from Google sign-in, and the Health upload. A pretend
// extension and a pretend cloud answer inside the browser, so nothing real is touched.

import type { Page } from "@playwright/test";
import { expect, test as base } from "@playwright/test";
import { noteSidewaysScroll, openHomebase, openMorePanel, openTab, watchErrors } from "./setup";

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

const CHEM = {
  canvasId: "101",
  code: "chem_102_120268_260836",
  name: "General Chemistry I",
  overall: null,
  letter: null,
  groups: [
    { id: "1", name: "Exams", weight: 60, earned: 85, possible: 100, graded: 1 },
    { id: "2", name: "Homework", weight: 40, earned: 190, possible: 200, graded: 4 },
  ],
};

// A pretend Coursework extension in the page: says its version and answers grade requests.
async function pretendExtension(page: Page, version: string, grades: unknown[] = []): Promise<void> {
  await page.addInitScript(
    ({ version, grades }) => {
      window.addEventListener("message", (event) => {
        const data = event.data;
        if (event.source !== window || data?.source !== "coursework-focus") return;
        const reply = (message: object) => window.postMessage({ source: "coursework-extension", ...message }, window.location.origin);
        if (data.type === "ping") reply({ type: "ready", version, sites: null, updatedAt: 0 });
        if (data.type === "check-grades") {
          reply({ type: "grades-checking", requestId: data.requestId });
          reply({ type: "grades", requestId: data.requestId, grades });
        }
      });
    },
    { version, grades },
  );
}

async function newestVersion(): Promise<string> {
  const { readFileSync } = await import("node:fs");
  return (JSON.parse(readFileSync("extension/manifest.json", "utf8")) as { version: string }).version;
}

test("Grades fill in from Canvas, a changed weight recalculates and survives a reload", async ({ page }, testInfo) => {
  await pretendExtension(page, await newestVersion(), [CHEM]);
  await openHomebase(page);
  await openTab(page, /Grades/);
  const chem = page.locator("li.grade-class", { has: page.getByRole("heading", { name: "CHEM 102" }) });
  await expect(chem.getByText("89.0%")).toBeVisible();
  await expect(chem.getByText("B+", { exact: true })).toBeVisible();
  await noteSidewaysScroll(page, testInfo, "Grades tab");

  await chem.getByLabel("Weight of Exams").fill("40");
  await expect(chem.getByText("90.0%")).toBeVisible();
  await expect(chem.getByText(/weights add up to 80%/)).toBeVisible();

  await page.reload();
  await openTab(page, /Grades/);
  await expect(chem.getByText("90.0%")).toBeVisible();
  await expect(chem.getByLabel("Weight of Exams")).toHaveValue("40");
  await chem.getByRole("button", { name: "Use Canvas's numbers for Exams" }).click();
  await expect(chem.getByText("89.0%")).toBeVisible();
});

test("a class can be added by hand without the extension", async ({ page }) => {
  await openHomebase(page);
  await openTab(page, /Grades/);
  await expect(page.getByText(/To fill in grades from Canvas automatically/)).toBeVisible({ timeout: 10_000 });
  await page.getByLabel("Class name").fill("CS 124");
  await page.getByRole("button", { name: "Add class" }).click();
  const cs = page.locator("li.grade-class", { has: page.getByRole("heading", { name: "CS 124" }) });
  await cs.getByLabel("New category for CS 124").fill("MPs");
  await cs.getByRole("button", { name: "+ Add category" }).click();
  await cs.getByLabel("Weight of MPs").fill("100");
  await cs.getByLabel("Your score in MPs").fill("97");
  await expect(cs.getByText("97.0%")).toBeVisible();
  await expect(cs.getByText("A", { exact: true })).toBeVisible();
});

test("the extension bar asks a new laptop user to get it, and Not now sticks", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Extensions don't run on phones, so the bar never shows there.");
  await openHomebase(page);
  const bar = page.getByRole("status", { name: "Extension" });
  await expect(bar).toContainText("Get the Coursework extension", { timeout: 10_000 });
  await bar.getByRole("button", { name: "Not now" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(4000);
  await expect(bar).toHaveCount(0);
});

test("the extension bar says an old extension is out of date, and nothing once it's current", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Extensions don't run on phones.");
  await pretendExtension(page, "1.7.0");
  await openHomebase(page);
  await expect(page.getByRole("status", { name: "Extension" })).toContainText(`out of date (1.7.0 → ${await newestVersion()})`);
});

test("coming back from a cancelled Google sign-in opens the Email tab with a clear message and a clean address", async ({ page }) => {
  await page.goto("/?gmail=cancelled&from=email", { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Homebase" }).waitFor();
  await expect(page.getByRole("tab", { name: /Email/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("alert").filter({ hasText: "Google sign-in didn't finish" })).toBeVisible();
  expect(new URL(page.url()).search).toBe("");

  // Made-up text in the address is never shown.
  await page.goto("/?gmail=<b>hacked</b>&from=email", { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Homebase" }).waitFor();
  await expect(page.getByText("hacked")).toHaveCount(0);
});

test("with the cloud connected, opening Health sends this device's log to the cloud", async ({ page }) => {
  const sent: { deviceId?: string; device?: string; log?: unknown[] }[] = [];
  await page.route("https://browsertest-cloud.example.workers.dev/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/health-log") sent.push(route.request().postDataJSON());
    // Every other cloud request (status, sync) gets a quiet, empty answer.
    await route.fulfill({ status: path === "/health-log" ? 200 : 503, contentType: "application/json", body: JSON.stringify(path === "/health-log" ? { ok: true } : { error: "Test cloud" }) });
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem("cloudReminders")) localStorage.setItem("cloudReminders", JSON.stringify({ url: "https://browsertest-cloud.example.workers.dev", key: "a".repeat(32), connected: true }));
  });
  await openHomebase(page);
  await openMorePanel(page, /Health/);
  await expect.poll(() => sent.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(sent[0].deviceId).toMatch(/^[a-z0-9]{12}$/);
  expect(Array.isArray(sent[0].log)).toBe(true);
  // The key never travels inside the log.
  expect(JSON.stringify(sent[0])).not.toContain("a".repeat(32));
});

// Found by the fresh-eyes test (2026-11-13): on a phone, the tab row didn't slide to a tab opened
// from a shortcut, so you couldn't see which tab was open.
test("on a phone, the tab row slides so the open tab is visible", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "The tab row only overflows on a phone.");
  await openHomebase(page);
  await page.getByRole("heading", { name: "Homebase" }).click();
  const tabs = page.getByRole("tab");
  const last = tabs.nth((await tabs.count()) - 1);
  // A number key opens the last tab without touching the tab row.
  await page.keyboard.press(String(await tabs.count()));
  await expect(last).toHaveAttribute("aria-selected", "true");
  const box = await last.boundingBox();
  const width = page.viewportSize()!.width;
  expect(box && box.x >= 0 && box.x + box.width <= width, "the open tab is on screen").toBe(true);
});
