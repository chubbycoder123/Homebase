// The tests Stryker runs for each small break it makes (npm run mutate): the quick logic tests and
// the Health screen test, not the slower whole-app screen tests, so a run takes minutes instead of
// hours. Stryker runs only the tests that reach the code it broke.
import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vite.config";

export default defineConfig((env) =>
  mergeConfig(typeof base === "function" ? base(env) : base, {
    test: { include: ["src/**/*.test.ts", "src/healthPanel.test.tsx"], pool: "threads" },
  }),
);
