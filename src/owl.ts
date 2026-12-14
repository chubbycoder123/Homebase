// Cengage OWL assignments, read by the browser extension. They're listed like Canvas assignments
// ("OWL homework", on OWL's real due date) and checked off once submitted. Assignments you added
// yourself for OWL are checked off too when they're in the same class (or mention OWL) and due on
// the same day as a submitted OWL assignment.

import type { Assignment } from "./assignments";
import { courseLabel } from "./assignments";
import { isManualId } from "./manualAssignments";

export interface OwlAssignment {
  id: string; // OWL's own number for it
  course: string; // Canvas's course code, like "chem_202_120268_265938"
  title: string; // OWL's name, like "Due Monday, November 3" (which can be days off)
  day: string; // YYYY-MM-DD, the real due date
  time: string; // HH:MM, or "" if OWL didn't give one
  submitted: boolean;
  link: string; // the Canvas module page that opens OWL
}

// What every OWL assignment is called in the list: OWL's own names are only dates, and wrong ones.
export const OWL_TITLE = "OWL homework";
const ID_PREFIX = "owl:";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const CANVAS_PAGE = "https://canvas.illinois.edu/";

// Keeps only well-formed assignments from the extension (or from the saved copy).
export function cleanOwlAssignments(value: unknown): OwlAssignment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((each): OwlAssignment[] => {
    if (typeof each !== "object" || each === null) return [];
    const { id, course, title, day, time, submitted, link } = each as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || typeof course !== "string" || typeof title !== "string" || typeof day !== "string" || !DAY.test(day)) return [];
    return [
      {
        id,
        course,
        title,
        day,
        time: typeof time === "string" && TIME.test(time) ? time : "",
        submitted: submitted === true,
        link: typeof link === "string" && link.startsWith(CANVAS_PAGE) ? link : "",
      },
    ];
  });
}

export function owlAssignmentId(owl: OwlAssignment): string {
  return `${ID_PREFIX}${owl.id}`;
}

// OWL assignments as list rows.
export function owlToAssignments(owlAssignments: OwlAssignment[]): Assignment[] {
  return owlAssignments.map((owl) => {
    const [year, month, date] = owl.day.split("-").map(Number);
    const [hour, minute] = owl.time ? owl.time.split(":").map(Number) : [23, 59];
    return {
      id: owlAssignmentId(owl),
      title: OWL_TITLE,
      course: courseLabel(owl.course),
      due: new Date(year, month - 1, date, hour, minute),
      allDay: owl.time === "",
      url: owl.link || undefined,
    };
  });
}

// "CHEM 202", "chem202", and "Chem 202 " all mean the same class.
const sameClass = (a: string, b: string) => a.replace(/\s+/g, "").toLowerCase() === b.replace(/\s+/g, "").toLowerCase();

function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The ids to check off: every submitted OWL assignment, and every added assignment that matches one.
export function owlSubmittedIds(assignments: Assignment[], owlAssignments: OwlAssignment[]): string[] {
  const submitted = owlAssignments.filter((owl) => owl.submitted);
  const added = assignments
    .filter((assignment) => isManualId(assignment.id))
    .filter((assignment) =>
      submitted.some(
        (owl) => owl.day === dayOf(assignment.due) && ((assignment.course !== "" && sameClass(assignment.course, courseLabel(owl.course))) || /\bowl\b/i.test(assignment.title)),
      ),
    )
    .map((assignment) => assignment.id);
  return [...submitted.map(owlAssignmentId), ...added];
}
