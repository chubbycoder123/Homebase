// Gives each class its own color (one of the course-c0 … course-c7 classes in styles.css).
// Classes get colors in alphabetical order, so the same classes keep the same colors.

export const COURSE_COLOR_COUNT = 8;

export function courseColorClasses(courses: string[]): Map<string, string> {
  const sorted = [...new Set(courses.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return new Map(sorted.map((course, index) => [course, `course-c${index % COURSE_COLOR_COUNT}`]));
}

// Adds colors for classes that aren't in the main list (like ones only in the class schedule),
// after the existing ones, so no class already shown changes color.
export function withMoreCourses(colors: Map<string, string>, more: string[]): Map<string, string> {
  const result = new Map(colors);
  const extra = [...new Set(more.filter((course) => course && !colors.has(course)))].sort((a, b) => a.localeCompare(b));
  extra.forEach((course, index) => result.set(course, `course-c${(colors.size + index) % COURSE_COLOR_COUNT}`));
  return result;
}
