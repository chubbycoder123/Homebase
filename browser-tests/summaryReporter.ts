// Writes a short summary of a browser test run to test-reports/<kind>/summary.json, for
// 🩺 Health (sent to the cloud by browser-tests/report.ts) and for reading later.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export interface RunSummary {
  kind: "tasks" | "simulate";
  finishedAt: number;
  passed: number;
  failed: number;
  total: number;
  failures: string[];
  warnings: string[];
  // Extra numbers a run adds (the simulated user's action count and slowest action).
  details: string[];
}

export default class SummaryReporter implements Reporter {
  private readonly kind: RunSummary["kind"];
  private readonly results: { test: TestCase; result: TestResult }[] = [];

  constructor(options: { kind: RunSummary["kind"] }) {
    this.kind = options.kind;
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    this.results.push({ test, result });
  }

  onEnd(result: FullResult): void {
    // A retried test counts once, by its last try.
    const last = new Map<string, { test: TestCase; result: TestResult }>();
    for (const entry of this.results) last.set(entry.test.id, entry);
    const finals = [...last.values()];
    const name = (test: TestCase) => `${test.parent.project()?.name ?? ""}: ${test.title}`;
    const failed = finals.filter(({ result: each }) => each.status !== "passed" && each.status !== "skipped");
    const summary: RunSummary = {
      kind: this.kind,
      finishedAt: Date.now(),
      passed: finals.filter(({ result: each }) => each.status === "passed").length,
      failed: failed.length + (result.status === "interrupted" || result.status === "timedout" ? 1 : 0),
      total: finals.length,
      failures: failed.map(({ test, result: each }) => `${name(test)} — ${(each.error?.message ?? each.status).split("\n")[0].replace(/\u001b\[[0-9;]*m/g, "")}`),
      warnings: finals.flatMap(({ test }) => test.annotations.filter((note) => note.type === "warning").map((note) => note.description ?? "")),
      details: finals.flatMap(({ test }) => test.annotations.filter((note) => note.type === "detail").map((note) => note.description ?? "")),
    };
    const folder = join("test-reports", this.kind);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "summary.json"), JSON.stringify(summary, null, 2));
  }
}
