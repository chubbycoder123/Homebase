// The Email tab against a stand-in for Gmail (see serveFakeGmail): which emails count as mandatory
// or useful, which are filtered out and why, search, marking seen, and what the tab says when
// Gmail's sign-in expires or Gmail is down. Nothing reaches Google.

import { expect, test as base } from "@playwright/test";
import { noteSidewaysScroll, openHomebase, openTab, serveFakeGmail, watchErrors } from "./setup";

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

const INBOX = [
  { id: "m1", from: "Prof. Rivera <rivera@illinois.edu>", subject: "Midterm 2 moved to Thursday", snippet: "Attendance is required. Bring your i-card.", hoursAgo: 2 },
  { id: "m2", from: "Canvas <notifications@instructure.com>", subject: "Announcement: extra office hours", snippet: "Office hours this Friday in Siebel.", hoursAgo: 5 },
  { id: "m3", from: "Illinois News <news@illinois.edu>", subject: "Weekly newsletter", snippet: "Join us for free pizza at homecoming!", hoursAgo: 8 },
  { id: "m4", from: "Shop <deals@shop.example>", subject: "Sale ends tonight", snippet: "50% off everything.", hoursAgo: 3 },
];

test("sorts mail into Mandatory and Useful info, says what it filtered out, and searches", async ({ page }) => {
  const gmail = await serveFakeGmail(page, INBOX);
  await openHomebase(page);
  await openTab(page, /Email/);

  const mandatory = page.locator(".email-section.mandatory");
  const useful = page.locator(".email-section.useful");
  await expect(mandatory).toContainText("Midterm 2 moved to Thursday");
  await expect(mandatory.locator("h2 .count")).toHaveText("1");
  await expect(useful).toContainText("Announcement: extra office hours");
  // The newsletter and the ad aren't shown as important.
  for (const section of [mandatory, useful]) {
    await expect(section).not.toContainText("Weekly newsletter");
    await expect(section).not.toContainText("Sale ends tonight");
  }
  await page.getByText(/Filtered out \(1\)/).click();
  await expect(page.getByText("Weekly newsletter")).toBeVisible();

  await page.getByRole("button", { name: "Mark “Midterm 2 moved to Thursday” as seen" }).click();
  await expect(mandatory.locator("h2 .count")).toHaveText("0");

  await page.getByLabel("Search your email").fill("office hours");
  await page.locator("form.search").getByRole("button", { name: "Search" }).click();
  const results = page.locator("section", { has: page.getByRole("heading", { name: "Search results" }) });
  await expect(results).toContainText("Announcement: extra office hours");
  await expect(results).not.toContainText("Midterm");
  expect(gmail.searches).toContain("office hours");

  await page.getByLabel("Search your email").fill("nothing like this");
  await page.locator("form.search").getByRole("button", { name: "Search" }).click();
  await expect(results).toContainText("No emails match that search.");
});

test("says so when Gmail is down, and asks to sign in again when the sign-in expires", async ({ page }) => {
  const gmail = await serveFakeGmail(page, INBOX);
  await openHomebase(page);
  await openTab(page, /Email/);
  await expect(page.locator(".email-section.mandatory")).toContainText("Midterm 2");

  gmail.fail = "down";
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.locator(".last-checked")).toContainText("Last check failed");
  // What was already shown stays.
  await expect(page.locator(".email-section.mandatory")).toContainText("Midterm 2");

  gmail.fail = "expired";
  await page.route("**/api/google/refresh", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText(/sign-in expired/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});
