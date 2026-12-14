// The Edge extension, loaded into a real Chromium browser (Edge is built on it): its pop-up's block
// list, the block list staying the same in the pop-up and in the app, "Extension connected" in the
// Focus tab, and a blocked site going to the blocked page during a focus session. Laptop only,
// since phones don't run extensions.

import { type BrowserContext, chromium, expect, test as base } from "@playwright/test";
import { resolve } from "node:path";
import { HOMEBASE_URL, openHomebase, openTab, setFolded } from "./setup";

const EXTENSION = resolve(import.meta.dirname, "..", "extension");

const test = base.extend<{ extensionContext: BrowserContext; extensionId: string }>({
  // eslint-disable-next-line no-empty-pattern
  extensionContext: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      baseURL: HOMEBASE_URL,
      viewport: { width: 1366, height: 768 },
      timezoneId: "America/Chicago",
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ extensionContext }, use) => {
    const worker = extensionContext.serviceWorkers()[0] ?? (await extensionContext.waitForEvent("serviceworker"));
    await use(new URL(worker.url()).host);
  },
});

test.skip(({ isMobile }) => isMobile, "Phones don't run extensions.");

test("the pop-up adds and removes blocked sites, and refuses bad ones", async ({ extensionContext, extensionId }) => {
  const popup = await extensionContext.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const sites = popup.locator("#sites li");
  await expect(sites).toHaveText(["youtube.com×"]);

  const box = popup.getByLabel("Site to block");
  await box.fill("https://www.Instagram.com/reels/123");
  await box.press("Enter");
  await expect(sites).toHaveText(["youtube.com×", "instagram.com×"]);

  for (const [typed, message] of [
    ["not a site", "doesn't look like a website"],
    ["instagram.com", "already on the list"],
    ["workers.dev", "would block Homebase"],
  ]) {
    await box.fill(typed);
    await box.press("Enter");
    await expect(popup.getByRole("alert")).toContainText(message);
  }
  await expect(sites).toHaveCount(2);

  await popup.getByRole("button", { name: "Stop blocking youtube.com" }).click();
  await expect(sites).toHaveText(["instagram.com×"]);
  await popup.reload();
  await expect(sites).toHaveText(["instagram.com×"]);
});

test("the app sees the extension, and the block list stays the same in both", async ({ extensionContext, extensionId }) => {
  const app = await extensionContext.newPage();
  await openHomebase(app);
  await openTab(app, /Focus/);
  await setFolded(app, "Blocked sites", false);
  await expect(app.getByText("✓ Extension connected")).toBeVisible();

  // Added in the app, shows in the pop-up.
  await app.getByLabel("Site to block").fill("reddit.com");
  await app.getByLabel("Site to block").press("Enter");
  const popup = await extensionContext.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.locator("#sites li", { hasText: "reddit.com" })).toHaveCount(1);

  // Removed in the pop-up, gone from the app without a reload.
  await popup.getByRole("button", { name: "Stop blocking reddit.com" }).click();
  await app.bringToFront();
  await expect(app.locator(".blocked-sites li", { hasText: "reddit.com" })).toHaveCount(0);
});

test("during a focus session a blocked site goes to the blocked page, and not after", async ({ extensionContext }) => {
  const app = await extensionContext.newPage();
  await openHomebase(app);
  await openTab(app, /Focus/);
  await setFolded(app, "Blocked sites", false);
  await expect(app.getByText("✓ Extension connected")).toBeVisible();
  const blockingOn = app.getByRole("checkbox", { name: /Block these sites during focus time/ });
  if (!(await blockingOn.isChecked())) await blockingOn.check();
  await expect(app.locator(".blocked-sites li", { hasText: "youtube.com" })).toHaveCount(1);

  await app.getByRole("button", { name: "Start", exact: true }).click();
  const other = await extensionContext.newPage();
  // The request never reaches YouTube: the extension sends it to its own page first.
  await expect(async () => {
    await other.goto("https://www.youtube.com/watch?v=test", { waitUntil: "commit" }).catch(() => {});
    expect(other.url()).toContain("blocked.html");
  }).toPass({ timeout: 10_000 });
  await expect(other.locator("body")).toContainText(/focus/i);

  await app.bringToFront();
  await app.getByRole("button", { name: "Reset", exact: true }).click();
  await other.route("**/*youtube.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>not blocked</p>" }));
  await expect(async () => {
    await other.goto("https://www.youtube.com/watch?v=test", { waitUntil: "commit" });
    expect(other.url()).not.toContain("blocked.html");
  }).toPass({ timeout: 10_000 });
});
