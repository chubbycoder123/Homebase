import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import { fetchGrades, groupPoints } from "./grades.js";

const canvasJson = (body: unknown) => new Response(`while(1);${JSON.stringify(body)}`, { headers: { "Content-Type": "application/json" } });

describe("fetchGrades", () => {
  it("reads each class's overall grade and syllabus categories with the browser's Canvas sign-in", async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes("/users/self/courses"))
        return canvasJson([
          { id: 1, course_code: "CHEM 102", name: "Chemistry", apply_assignment_group_weights: true, enrollments: [{ type: "student", computed_current_score: 88.5, computed_current_grade: "B+" }] },
          { id: 2, course_code: "MATH 231", name: "Calculus II", hide_final_grades: true, enrollments: [{ type: "student", computed_current_score: 70 }] },
        ]);
      if (url.includes("/courses/1/assignment_groups"))
        return canvasJson([
          {
            id: 10,
            name: "Exams",
            group_weight: 60,
            assignments: [
              { points_possible: 100, submission: { score: 85 } },
              { points_possible: 100, submission: { score: null } },
              { points_possible: 50, omit_from_final_grade: true, submission: { score: 50 } },
              { points_possible: 20, submission: { score: 0, excused: true } },
            ],
          },
        ]);
      return canvasJson([{ id: 20, name: "Homework", group_weight: 0, assignments: [{ points_possible: 10, submission: { score: 9 } }] }]);
    });
    expect(await fetchGrades(fetchFn)).toEqual([
      { canvasId: "1", code: "CHEM 102", name: "Chemistry", overall: 88.5, letter: "B+", groups: [{ id: "10", name: "Exams", weight: 60, earned: 85, possible: 100, graded: 1 }] },
      // The teacher hides the total, and the class isn't weighted.
      { canvasId: "2", code: "MATH 231", name: "Calculus II", overall: null, letter: null, groups: [{ id: "20", name: "Homework", weight: null, earned: 9, possible: 10, graded: 1 }] },
    ]);
    expect(fetchFn.mock.calls.every(([, init]) => (init as RequestInit).credentials === "include")).toBe(true);
  });

  it("still lists a class whose categories Canvas won't share, but stops when signed out", async () => {
    const forbidden = async (url: string) => (url.includes("/users/self/courses") ? canvasJson([{ id: 3, course_code: "LAS 122", enrollments: [] }]) : new Response("nope", { status: 403, headers: { "Content-Type": "application/json" } }));
    expect(await fetchGrades(forbidden)).toEqual([{ canvasId: "3", code: "LAS 122", name: "", overall: null, letter: null, groups: [] }]);
    const signedOut = async () => new Response("<html>Log in</html>", { headers: { "Content-Type": "text/html" } });
    await expect(fetchGrades(signedOut)).rejects.toThrow("Sign in to Canvas");
  });

  it("counts nothing for a group with no graded work", () => {
    expect(groupPoints({ assignments: [{ points_possible: 10, submission: null }] })).toEqual({ earned: 0, possible: 0, graded: 0 });
  });
});
