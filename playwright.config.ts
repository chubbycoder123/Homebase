// Browser task tests (npm run tasks): real Chromium, driving Homebase through the things Ryan does,
// at phone and laptop size. They run against the online app unless HOMEBASE_URL says otherwise
// (for example http://localhost:5173), with a made-up Canvas feed served inside the browser, so
// they never touch real accounts. The simulated user has its own config (playwright.sim.config.ts).
import { defineConfig } from "@playwright/test";
import { browserProjects, HOMEBASE_URL } from "./browser-tests/setup";

export default defineConfig({
  testDir: "browser-tests",
  testMatch: "**/*.task.ts",
  outputDir: "test-reports/tasks/results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "test-reports/tasks/html", open: "never" }], ["./browser-tests/summaryReporter.ts", { kind: "tasks" }]],
  use: { baseURL: HOMEBASE_URL, timezoneId: "America/Chicago", locale: "en-US", screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: browserProjects(),
});
