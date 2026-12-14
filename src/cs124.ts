// CS 124 homework, read from cs124.org/lessons by the browser extension. Each lesson's homework is
// listed in CS 124, due by the end of the day after the lesson, and checked off once cs124.org
// shows it complete.

import type { Assignment } from "./assignments";

export interface Cs124Homework {
  id: string; // cs124.org's id for the lesson, like "fall2026-java-trees"
  title: string; // the lesson's title, like "Trees"
  lessonDay: string; // YYYY-MM-DD, the day of the lesson
  done: boolean;
  link: string; // the lesson's page on cs124.org
}

export const CS124_COURSE = "CS 124";
const ID_PREFIX = "cs124:";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SITE = "https://www.cs124.org/";

// Keeps only well-formed homework from the extension (or from the saved copy).
export function cleanCs124Homework(value: unknown): Cs124Homework[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((each): Cs124Homework[] => {
    if (typeof each !== "object" || each === null) return [];
    const { id, title, lessonDay, done, link } = each as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || typeof title !== "string" || typeof lessonDay !== "string" || !DAY.test(lessonDay)) return [];
    return [{ id, title, lessonDay, done: done === true, link: typeof link === "string" && link.startsWith(SITE) ? link : SITE + "lessons" }];
  });
}

export function cs124AssignmentId(homework: Cs124Homework): string {
  return `${ID_PREFIX}${homework.id}`;
}

// Homework as list rows, due by the end of the day after its lesson.
export function cs124ToAssignments(homework: Cs124Homework[]): Assignment[] {
  return homework.map((each) => {
    const [year, month, date] = each.lessonDay.split("-").map(Number);
    return {
      id: cs124AssignmentId(each),
      title: `Homework: ${each.title}`,
      course: CS124_COURSE,
      due: new Date(year, month - 1, date + 1, 23, 59),
      allDay: true,
      url: each.link,
    };
  });
}

export function cs124DoneIds(homework: Cs124Homework[]): string[] {
  return homework.filter((each) => each.done).map(cs124AssignmentId);
}
