// Reads your grades from Canvas with the Canvas sign-in already in this browser (2026-11-13, Ryan's
// request): each current class's overall grade when Canvas shows one, and its assignment groups
// (the syllabus categories, like "Exams 40%") with your points in each, so the app can work out a
// grade when Canvas doesn't show one.

import { CANVAS, CanvasError, getAll } from "./canvas.js";

function finiteOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// Your points in one assignment group, counting only graded work that counts toward the grade.
export function groupPoints(group) {
  let earned = 0;
  let possible = 0;
  let graded = 0;
  for (const assignment of group.assignments ?? []) {
    const submission = assignment.submission;
    const score = finiteOrNull(submission?.score);
    const outOf = finiteOrNull(assignment.points_possible);
    if (assignment.omit_from_final_grade || submission?.excused || score === null || outOf === null) continue;
    earned += score;
    possible += outOf;
    graded += 1;
  }
  return { earned, possible, graded };
}

// One class as the app wants it: Canvas's overall grade (null when the teacher hides it) and its
// categories with their weights (null when the class isn't weighted).
export function toClassGrades(course, groups) {
  const enrollment = (course.enrollments ?? []).find((e) => e.type === "student") ?? {};
  const weighted = course.apply_assignment_group_weights === true;
  return {
    canvasId: String(course.id),
    code: String(course.course_code ?? course.name ?? ""),
    name: String(course.name ?? ""),
    overall: course.hide_final_grades ? null : finiteOrNull(enrollment.computed_current_score),
    letter: course.hide_final_grades || typeof enrollment.computed_current_grade !== "string" ? null : enrollment.computed_current_grade,
    groups: groups.map((group) => ({
      id: String(group.id),
      name: String(group.name ?? ""),
      weight: weighted ? finiteOrNull(group.group_weight) : null,
      ...groupPoints(group),
    })),
  };
}

// Every current class you're a student in. A class whose categories Canvas won't share still
// comes back, with no categories.
export async function fetchGrades(fetchFn = fetch) {
  const courses = await getAll(`${CANVAS}/api/v1/users/self/courses?enrollment_state=active&enrollment_type=student&include[]=total_scores&per_page=100`, fetchFn);
  const classes = [];
  for (const course of courses) {
    let groups = [];
    try {
      groups = await getAll(`${CANVAS}/api/v1/courses/${course.id}/assignment_groups?include[]=assignments&include[]=submission&per_page=100`, fetchFn);
    } catch (error) {
      if (error instanceof CanvasError && /sign in/i.test(error.message)) throw error;
    }
    classes.push(toClassGrades(course, groups));
  }
  return classes;
}
