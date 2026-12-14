import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import { cs124Homework, fetchCs124Homework, lessonDay } from "./cs124.js";

// Lesson headings as read from cs124.org/lessons (copied from the real page, Nov 2026).
const trees = { id: "fall2026-java-trees", date: "Thu 11/05/2026", title: "Thu 11/05/2026: Trees", href: "/lessons/Fall2026/java/103_trees", status: "done" };
const recursion = { id: "fall2026-java-recursion", date: "Wed 11/04/2026", title: "Wed 11/04/2026: Recursion", href: "/lessons/Fall2026/java/102_recursion", status: "started" };
// A lesson with no homework has no status at all.
const noHomework = { id: "fall2026-java-testing", date: "Fri 09/25/2026", title: "Fri 09/25/2026: Testing and Compilation", href: "/lessons/Fall2026/java/x", status: null };

describe("reading CS 124 lessons", () => {
  it("gives each lesson with homework its title, day, whether it's done, and its page", () => {
    expect(cs124Homework([trees, recursion, noHomework])).toEqual([
      { id: "fall2026-java-trees", title: "Trees", lessonDay: "2026-11-05", done: true, link: "https://www.cs124.org/lessons/Fall2026/java/103_trees" },
      { id: "fall2026-java-recursion", title: "Recursion", lessonDay: "2026-11-04", done: false, link: "https://www.cs124.org/lessons/Fall2026/java/102_recursion" },
    ]);
    expect(cs124Homework(undefined)).toEqual([]);
  });

  it("reads cs124.org's dates", () => {
    expect(lessonDay("Mon 08/24/2026")).toBe("2026-08-24");
    expect(lessonDay("soon")).toBeNull();
  });

  it("asks you to sign in when cs124.org shows Access Restricted", async () => {
    await expect(fetchCs124Homework(vi.fn(async () => ({ signedOut: true })))).rejects.toThrow(/Sign in to cs124.org/);
    expect(await fetchCs124Homework(vi.fn(async () => ({ lessons: [trees] })))).toHaveLength(1);
  });
});
