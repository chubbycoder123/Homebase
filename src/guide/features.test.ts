import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TAB_IDS } from "../layout/tabs";
import { collectSearchItems } from "../search/collect";
import { RESULTS_PER_GROUP, search } from "../search/search";
import { FEATURES, GUIDE_AREAS, isNew, searchFeatures } from "./features";

// All the app's component code, to check that "Go there" targets still exist.
const sourceDir = fileURLToPath(new URL("..", import.meta.url));
const componentSource = readdirSync(sourceDir)
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => readFileSync(join(sourceDir, file), "utf8"))
  .join("\n");

describe("feature catalog", () => {
  it("has a unique id, a real date, and text for every feature", () => {
    expect(new Set(FEATURES.map((feature) => feature.id)).size).toBe(FEATURES.length);
    for (const feature of FEATURES) {
      expect(feature.added).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(feature.name && feature.does && feature.where).toBeTruthy();
    }
  });

  it("covers every tab", () => {
    for (const area of GUIDE_AREAS) {
      expect(FEATURES.some((feature) => feature.area === area.id)).toBe(true);
    }
    expect(GUIDE_AREAS.map((area) => area.id)).toEqual([...TAB_IDS, "header"]);
  });

  it("only jumps to places that exist in the app", () => {
    for (const feature of FEATURES) {
      const anchor = feature.goTo?.anchor;
      if (anchor) expect(componentSource, `${feature.id} → #${anchor}`).toContain(`id="${anchor}"`);
    }
  });
});

describe("isNew and searchFeatures", () => {
  it("marks features new for a week and finds them by any words", () => {
    const snooze = FEATURES.find((feature) => feature.id === "snooze")!;
    expect(isNew(snooze, new Date(2026, 9, 22))).toBe(true);
    expect(isNew(snooze, new Date(2026, 9, 23))).toBe(false);
    expect(searchFeatures(FEATURES, "hide tomorrow").map((feature) => feature.id)).toContain("snooze");
    expect(searchFeatures(FEATURES, "  ")).toHaveLength(FEATURES.length);
    expect(searchFeatures(FEATURES, "zzzz")).toEqual([]);
  });
});

describe("reaching the ☰ More panels from Search", () => {
  it("finds a feature that opens each panel in the More menu when you search its name", () => {
    for (const panel of ["guide", "reminders", "theme", "layout", "simplify", "sites", "backup", "health"] as const) {
      expect(searchFeatures(FEATURES, panel).some((feature) => feature.goTo?.panel === panel)).toBe(true);
    }
  });
});

describe("every feature is easy to find and explained", () => {
  const items = collectSearchItems({ assignments: [], events: [], dailyTasks: [], notes: [], decks: [], classTimes: [], features: FEATURES });
  // The words a person would type: the name without emoji or punctuation.
  const typed = (name: string) => name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim();

  it("shows up in 🔍 Search, without Show all, when you type its name", () => {
    for (const feature of FEATURES) {
      const shown = search(items, typed(feature.name))
        .find((group) => group.kind === "feature")
        ?.results.slice(0, RESULTS_PER_GROUP)
        .map((result) => result.id);
      expect(shown, `searching "${typed(feature.name)}"`).toContain(feature.id);
    }
  });

  it("has a real explanation of what it does and where it is", () => {
    for (const feature of FEATURES) {
      expect(feature.does.length, `${feature.id}: what it does`).toBeGreaterThanOrEqual(50);
      expect(feature.where.length, `${feature.id}: where it is`).toBeGreaterThanOrEqual(15);
      expect(feature.does, `${feature.id} ends like a sentence`).toMatch(/[.!)”]$/);
      expect(feature.where, `${feature.id} ends like a sentence`).toMatch(/[.!)”]$/);
    }
  });

  it("was added on a real day, not in the future", () => {
    for (const feature of FEATURES) {
      const [year, month, day] = feature.added.split("-").map(Number);
      const date = new Date(year, month - 1, day);
      expect(date.getDate(), `${feature.id}: ${feature.added}`).toBe(day);
      expect(date.getTime(), `${feature.id}: ${feature.added}`).toBeLessThanOrEqual(Date.now());
    }
  });

  it("points at today's header, not the old one", () => {
    for (const feature of FEATURES) {
      // The old top-bar buttons are inside ☰ More now; only Search and More are "at the top".
      if (feature.id !== "search" && feature.id !== "more-menu") expect(feature.where, feature.id).not.toMatch(/at the top/);
      // The extension now needs 1.4 for every Canvas and OWL feature.
      expect(feature.where, feature.id).not.toMatch(/extension 1\.[0-3]\+/);
    }
  });

  // Guest mode has none on purpose: "Go there" would start it and hide your things.
  it("has a way to get there for everything except install, the online address, Search itself, and guest mode", () => {
    const withoutGoTo = FEATURES.filter((feature) => !feature.goTo).map((feature) => feature.id);
    expect(withoutGoTo.sort()).toEqual(["guest-mode", "install", "more-menu", "online", "search"]);
  });
});

describe("what 🔍 Search says under a feature", () => {
  it("says where the feature is, not just which part of the Guide it's in", () => {
    const items = collectSearchItems({ assignments: [], events: [], dailyTasks: [], notes: [], decks: [], classTimes: [], features: FEATURES });
    const detail = (id: string) => items.find((item) => item.kind === "feature" && item.id === id)?.detail;
    expect(detail("dark-mode")).toBe("Feature · ☰ More → 🎨 Theme, then Light / dark");
    // Long directions are cut to their first part.
    expect(detail("check-off")).toBe("Feature · Assignments tab");
    for (const feature of FEATURES) expect(detail(feature.id)!.length, feature.id).toBeLessThanOrEqual(70);
  });
});
