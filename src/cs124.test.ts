import { describe, expect, it } from "vitest";
import type { Cs124Homework } from "./cs124";
import { cleanCs124Homework, cs124DoneIds, cs124ToAssignments } from "./cs124";

const LINK = "https://www.cs124.org/lessons/Fall2026/java/103_trees";
const homework = (id: string, lessonDay: string, done: boolean): Cs124Homework => ({ id, title: "Trees", lessonDay, done, link: LINK });

describe("CS 124 homework", () => {
  it("lists each lesson's homework in CS 124, due by the end of the day after the lesson, opening the lesson", () => {
    expect(cs124ToAssignments([homework("fall2026-java-trees", "2026-11-05", false)])).toEqual([
      { id: "cs124:fall2026-java-trees", title: "Homework: Trees", course: "CS 124", due: new Date(2026, 10, 6, 23, 59), allDay: true, url: LINK },
    ]);
    // A Friday lesson's homework is due Saturday, and one at the end of a month is due the 1st.
    expect(cs124ToAssignments([homework("a", "2026-10-31", false)])[0].due).toEqual(new Date(2026, 10, 1, 23, 59));
  });

  it("checks off only the homework cs124.org shows as done", () => {
    expect(cs124DoneIds([homework("a", "2026-11-04", true), homework("b", "2026-11-05", false)])).toEqual(["cs124:a"]);
  });

  it("keeps only well-formed homework from the extension, and only cs124.org links", () => {
    const good = homework("a", "2026-11-05", true);
    expect(cleanCs124Homework([good, { ...good, id: "" }, { ...good, lessonDay: "11/05/2026" }, null, 7])).toEqual([good]);
    expect(cleanCs124Homework([{ ...good, link: "https://evil.example/" }])).toEqual([{ ...good, link: "https://www.cs124.org/lessons" }]);
    expect(cleanCs124Homework("nope")).toEqual([]);
  });
});
