// The simulated user (npm run simulate; see browser-tests/simulatedUser.sim.ts). Same setup as the
// task tests (playwright.config.ts), one long run per screen size.
import { defineConfig } from "@playwright/test";
import { browserProjects, HOMEBASE_URL } from "./browser-tests/setup";

export default defineConfig({
  testDir: "browser-tests",
  testMatch: "**/*.sim.ts",
  outputDir: "test-reports/simulate/results",
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "test-reports/simulate/html", open: "never" }], ["./browser-tests/summaryReporter.ts", { kind: "simulate" }]],
  use: { baseURL: HOMEBASE_URL, timezoneId: "America/Chicago", locale: "en-US", screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: browserProjects(),
});
