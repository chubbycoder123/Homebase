import { describe, expect, it } from "vitest";
import { courseColorClasses, withMoreCourses } from "./courseColors";

describe("courseColorClasses", () => {
  it("gives each class a different color, the same way every time", () => {
    const colors = courseColorClasses(["MATH 231", "CHEM 202", "LAS 122", "CHEM 202", ""]);
    expect([...colors.entries()]).toEqual([
      ["CHEM 202", "course-c0"],
      ["LAS 122", "course-c1"],
      ["MATH 231", "course-c2"],
    ]);
    expect(courseColorClasses(["LAS 122", "MATH 231", "CHEM 202"])).toEqual(colors);
  });

  it("reuses colors only after running out of them", () => {
    const colors = courseColorClasses(Array.from({ length: 9 }, (_, i) => `CLASS ${i + 1}`));
    expect(new Set([...colors.values()].slice(0, 8)).size).toBe(8);
    expect(colors.get("CLASS 9")).toBe("course-c0");
  });
});

describe("withMoreCourses", () => {
  it("gives schedule-only classes new colors without changing existing ones", () => {
    const base = courseColorClasses(["MATH 231", "CHEM 202"]);
    const more = withMoreCourses(base, ["PHYS 211", "CHEM 202", "ARTD 101"]);
    expect(more.get("CHEM 202")).toBe(base.get("CHEM 202"));
    expect(more.get("MATH 231")).toBe(base.get("MATH 231"));
    expect([more.get("ARTD 101"), more.get("PHYS 211")]).toEqual(["course-c2", "course-c3"]);
  });
});
