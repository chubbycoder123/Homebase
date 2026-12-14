import type { CalendarEvent } from "./ics";

export interface Assignment {
  id: string;
  title: string;
  course: string;
  due: Date;
  allDay: boolean;
  url?: string;
}

export interface AssignmentGroups {
  overdue: Assignment[];
  nextSevenDays: Assignment[];
  later: Assignment[];
  completedUpcoming: Assignment[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Turns a Canvas course tag into a readable name:
// "math_231_120268_260836" → "MATH 231", "FA26 LAS 122" → "LAS 122".
export function courseLabel(tag: string): string {
  const coded = /^([a-z]+)_(\d+[a-z]?)_\d+/i.exec(tag);
  if (coded) {
    return `${coded[1].toUpperCase()} ${coded[2].toUpperCase()}`;
  }
  // Non-course Canvas groups like "citl_citl_open_260025" become "CITL".
  const group = /^([a-z]+)_[a-z0-9_]*\d+$/i.exec(tag);
  if (group) {
    return group[1].toUpperCase();
  }
  return tag.replace(/^(FA|SP|SU|WI)\d{2}\s+/i, "").trim();
}

// Canvas puts the course at the end of each title in square brackets.
export function splitTitle(summary: string): { title: string; course: string } {
  const match = /^(.*?)\s*\[([^\]]+)\]\s*$/.exec(summary);
  if (!match) {
    return { title: summary.trim(), course: "" };
  }
  // Drops section details like "(CHEM 203 AB5 Fall 2026 CRN38843)" that Canvas adds to some titles.
  const title = match[1].replace(/\s*\([^)]*\b(?:CRN\d+|(?:Fall|Spring|Summer|Winter) \d{4})[^)]*\)/gi, "").trim();
  return { title: title || match[1].trim(), course: courseLabel(match[2]) };
}

// Canvas's feed links each assignment to its calendar
// (".../calendar?include_contexts=course_12345&month=11#assignment_67890"). Clicking it should open
// the assignment itself (2026-11-19, Ryan's request), so this turns it into
// ".../courses/12345/assignments/67890"; quizzes and discussions forward from there. Any other
// link is kept as it is.
export function directAssignmentLink(link: string | undefined): string | undefined {
  if (!link) return link;
  try {
    const url = new URL(link);
    const course = /^course_(\d+)$/.exec(url.searchParams.get("include_contexts") ?? "");
    const assignment = /^#assignment_(\d+)$/.exec(url.hash);
    if (url.protocol !== "https:" || !url.pathname.endsWith("/calendar") || !course || !assignment) return link;
    return `${url.origin}/courses/${course[1]}/assignments/${assignment[1]}`;
  } catch {
    return link;
  }
}

// Keeps only assignments; lectures and office hours are calendar events, not tasks.
export function toAssignments(events: CalendarEvent[]): Assignment[] {
  return events
    .filter((event) => event.uid.startsWith("event-assignment-"))
    .map((event) => ({
      id: event.uid,
      ...splitTitle(event.summary),
      due: event.start,
      allDay: event.allDay,
      url: directAssignmentLink(event.url),
    }));
}

export type Urgency = "overdue" | "soon" | "later";

export interface CourseGroup {
  course: string;
  items: { assignment: Assignment; urgency: Urgency }[];
}

const NO_COURSE = "Other";

// Regroups the to-do list by class: courses in alphabetical order (anything without a
// course last), each soonest first, keeping how urgent each assignment is.
export function groupByCourse(groups: AssignmentGroups): CourseGroup[] {
  const byCourse = new Map<string, CourseGroup["items"]>();
  const add = (assignments: Assignment[], urgency: Urgency) => {
    for (const assignment of assignments) {
      const course = assignment.course || NO_COURSE;
      byCourse.set(course, [...(byCourse.get(course) ?? []), { assignment, urgency }]);
    }
  };
  add(groups.overdue, "overdue");
  add(groups.nextSevenDays, "soon");
  add(groups.later, "later");
  return [...byCourse.entries()]
    .sort(([a], [b]) => (a === NO_COURSE ? 1 : b === NO_COURSE ? -1 : a.localeCompare(b)))
    .map(([course, items]) => ({ course, items: items.sort((x, y) => x.assignment.due.getTime() - y.assignment.due.getTime()) }));
}

// Sorts soonest first. Past assignments show up only while they are not marked done,
// and only for a week; anything more than 7 days overdue drops off the list.
export function groupAssignments(assignments: Assignment[], doneIds: Set<string>, now: Date): AssignmentGroups {
  const sorted = [...assignments].sort((a, b) => a.due.getTime() - b.due.getTime());
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const weekFromNow = now.getTime() + 7 * DAY_MS;
  const groups: AssignmentGroups = { overdue: [], nextSevenDays: [], later: [], completedUpcoming: [] };
  for (const assignment of sorted) {
    const due = assignment.due.getTime();
    const done = doneIds.has(assignment.id);
    if (due < now.getTime()) {
      if (!done && due >= weekAgo) {
        groups.overdue.push(assignment);
      }
    } else if (done) {
      groups.completedUpcoming.push(assignment);
    } else if (due <= weekFromNow) {
      groups.nextSevenDays.push(assignment);
    } else {
      groups.later.push(assignment);
    }
  }
  return groups;
}
