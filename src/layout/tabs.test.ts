import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, DEFAULT_SECTIONS, moveSection, moveTab, PLACEMENTS, placementOn, renameTab, sanitizeLayout, setHidden, startingTab, tabName, visibleTabs } from "./tabs";

describe("reordering tabs", () => {
  it("moves a tab to a new spot and keeps every other tab", () => {
    expect(moveTab(DEFAULT_LAYOUT, "study", 1).order).toEqual(["assignments", "study", "email", "focus", "grades", "weather"]);
    expect(moveTab(DEFAULT_LAYOUT, "assignments", 99).order).toEqual(["email", "focus", "study", "grades", "weather", "assignments"]);
    expect(moveTab(DEFAULT_LAYOUT, "focus", -5).order).toEqual(["focus", "assignments", "email", "study", "grades", "weather"]);
  });
});

describe("reordering sections", () => {
  it("moves a section within its own tab only", () => {
    const layout = moveSection(DEFAULT_LAYOUT, "assignments", "events", 0);
    expect(layout.sections.assignments).toEqual(["events", "today", "assignments", "schedule"]);
    expect(layout.sections.focus).toEqual(DEFAULT_SECTIONS.focus);
  });

  it("keeps saved section orders valid", () => {
    const layout = sanitizeLayout({ sections: { assignments: ["assignments", "fake", "assignments"], email: "nope" } });
    expect(layout.sections.assignments).toEqual(["today", "events", "assignments", "schedule"]);
    expect(layout.sections.email).toEqual(DEFAULT_SECTIONS.email);
  });
});

describe("hiding tabs", () => {
  it("hides and shows tabs, but always keeps one visible", () => {
    let layout = setHidden(DEFAULT_LAYOUT, "email", true);
    expect(visibleTabs(layout)).toEqual(["assignments", "focus", "study", "grades", "weather"]);
    layout = setHidden(setHidden(setHidden(setHidden(layout, "focus", true), "study", true), "grades", true), "weather", true);
    expect(visibleTabs(setHidden(layout, "assignments", true))).toEqual(["assignments"]);
    expect(visibleTabs(setHidden(layout, "email", false))).toEqual(["assignments", "email"]);
  });
});

describe("renaming tabs", () => {
  it("uses your name, and goes back to the default when cleared", () => {
    const renamed = renameTab(DEFAULT_LAYOUT, "assignments", "  Homework ");
    expect(tabName(renamed, "assignments")).toBe("Homework");
    expect(tabName(renameTab(renamed, "assignments", ""), "assignments")).toBe("Assignments");
    expect(tabName(renameTab(DEFAULT_LAYOUT, "study", "x".repeat(40)), "study")).toHaveLength(20);
  });
});

describe("start-up tab", () => {
  it("opens the chosen tab, the last-used tab, or the first visible one if that's hidden", () => {
    expect(startingTab({ ...DEFAULT_LAYOUT, startTab: "focus" })).toBe("focus");
    expect(startingTab({ ...DEFAULT_LAYOUT, startTab: "last", lastTab: "study" })).toBe("study");
    expect(startingTab({ ...DEFAULT_LAYOUT, startTab: "email", hidden: ["email"], order: ["email", "study", "focus", "assignments"] })).toBe("study");
  });
});

describe("sanitizeLayout", () => {
  it("repairs a damaged saved layout", () => {
    const layout = sanitizeLayout({
      order: ["study", "study", "nonsense", "email"],
      hidden: ["assignments", "email", "focus", "study", "grades", "weather"],
      names: { email: "  Inbox ", study: "", fake: "x" },
      placement: "diagonal",
      labelStyle: "icon",
      startTab: "last",
      lastTab: "focus",
    });
    expect(layout).toEqual({
      sections: DEFAULT_SECTIONS,
      order: ["study", "email", "assignments", "focus", "grades", "weather"],
      hidden: [],
      names: { email: "Inbox" },
      placement: "top",
      labelStyle: "icon",
      labelsVersion: 2,
      density: "comfortable",
      startTab: "last",
      lastTab: "focus",
    });
    expect(sanitizeLayout(null)).toEqual(DEFAULT_LAYOUT);
  });
});

describe("sections added to the app later", () => {
  it("go where they belong in a saved order instead of at the end", () => {
    // A layout saved before Pinned existed, with Useful info moved first.
    const layout = sanitizeLayout({ sections: { email: ["useful", "search", "mandatory"] } });
    expect(layout.sections.email).toEqual(["pinned", "useful", "search", "mandatory"]);
    const focus = sanitizeLayout({ sections: { focus: ["settings", "task", "timer", "blocked"] } });
    expect(focus.sections.focus).toEqual(["settings", "task", "timer", "stats", "blocked"]);
  });
});

describe("density", () => {
  it("is comfortable unless compact was chosen", () => {
    expect(sanitizeLayout({}).density).toBe("comfortable");
    expect(sanitizeLayout({ density: "compact" }).density).toBe("compact");
    expect(sanitizeLayout({ density: "tiny" }).density).toBe("comfortable");
  });
});

describe("tab labels", () => {
  it("switches an old saved 'Names only' to icons once, then respects 'Names only' if chosen again", () => {
    expect(sanitizeLayout({ labelStyle: "text" }).labelStyle).toBe("icon-text");
    const chosenAgain = sanitizeLayout({ labelStyle: "text", labelsVersion: 2 });
    expect(chosenAgain.labelStyle).toBe("text");
    expect(sanitizeLayout({ labelStyle: "icon" }).labelStyle).toBe("icon");
  });
});

describe("the right-side tab placement", () => {
  it("is a layout choice, and a saved right-side layout stays right after a reload", () => {
    expect(PLACEMENTS.map((placement) => placement.label)).toContain("Right side");
    expect(sanitizeLayout({ ...DEFAULT_LAYOUT, placement: "right" }).placement).toBe("right");
  });

  it("moves to the top on narrow screens like phones, like the left side bar", () => {
    expect(placementOn("right", true)).toBe("top");
    expect(placementOn("left", true)).toBe("top");
    expect(placementOn("right", false)).toBe("right");
    expect(placementOn("bottom", true)).toBe("bottom");
  });
});
