// Your grade in each class (🎓 Grades tab, 2026-11-13, Ryan's request). Canvas classes come from the
// Coursework extension: the overall grade when Canvas shows one, and the categories from the
// syllabus (like "Exams, 40%") with your score in each. Anything can be corrected by hand, and a
// correction stays when Canvas is checked again. Classes that aren't on Canvas (OWL, CS 124) are
// added by hand.

import { courseLabel } from "../assignments";

export type EditableField = "name" | "weight" | "score";

export interface GradeCategory {
  id: string;
  name: string;
  // Percent of the final grade, or null when the class isn't weighted.
  weight: number | null;
  // Your percent in this category, or null when nothing's graded yet.
  score: number | null;
  // The score as you typed it when it was a fraction ("45/50"), so the box keeps showing it.
  fraction: string | null;
  // Canvas's points, shown beside the percent.
  points: { earned: number; possible: number } | null;
  fromCanvas: boolean;
  // What Canvas itself says, so "Use Canvas's" can put it back.
  canvas: { name: string; weight: number | null; score: number | null } | null;
  // Fields you changed, which Canvas doesn't overwrite.
  edited: EditableField[];
}

export interface GradeClass {
  id: string;
  name: string;
  canvasId: string | null;
  // Canvas's overall grade, or null when it doesn't show one.
  overall: number | null;
  letter: string | null;
  categories: GradeCategory[];
  // Canvas categories you deleted, so they don't come back.
  removed: string[];
  // Hidden from the list (like a Canvas group that isn't really a class).
  hidden: boolean;
}

// One class as the extension reads it from Canvas (extension/grades.js).
export interface FetchedClass {
  canvasId: string;
  code: string;
  name: string;
  overall: number | null;
  letter: string | null;
  groups: { id: string; name: string; weight: number | null; earned: number; possible: number; graded: number }[];
}

export const MAX_WEIGHT = 100;
// Extra credit can push a category past 100%.
export const MAX_SCORE = 150;
export const MAX_NAME_LENGTH = 60;

const FIELDS: EditableField[] = ["name", "weight", "score"];

function text(value: unknown, max = MAX_NAME_LENGTH): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function numberIn(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function round(value: number, places = 2): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export type ParsedScore = { kind: "ok"; score: number | null; fraction: string | null } | { kind: "typing" } | { kind: "bad"; why: "form" | "range" };

const NUMBER = /^(\d+\.?\d*|\.\d+)$/;
const FRACTION = /^(\d+\.?\d*|\.\d+)\s*\/\s*(\d+\.?\d*|\.\d+)$/;
const HALF_FRACTION = /^(\d+\.?\d*|\.\d+)\s*\/\s*\.?$/;

// Reads what's typed in a score box: a percent ("92.5") or a fraction ("45/50", which is 90).
// "typing" is a fraction that isn't finished yet ("45/").
export function parseScore(input: string, max = MAX_SCORE): ParsedScore {
  const typed = input.trim();
  if (typed === "") return { kind: "ok", score: null, fraction: null };
  const parts = FRACTION.exec(typed);
  if (parts) {
    const earned = Number(parts[1]);
    const possible = Number(parts[2]);
    if (possible === 0) return { kind: "bad", why: "form" };
    const score = round((earned / possible) * 100);
    return score <= max ? { kind: "ok", score, fraction: `${parts[1]}/${parts[2]}` } : { kind: "bad", why: "range" };
  }
  if (HALF_FRACTION.test(typed)) return { kind: "typing" };
  if (!NUMBER.test(typed)) return { kind: "bad", why: "form" };
  const score = Number(typed);
  return score <= max ? { kind: "ok", score, fraction: null } : { kind: "bad", why: "range" };
}

// A saved fraction is kept only while it still gives the saved score.
function cleanFraction(raw: unknown, score: number | null): string | null {
  if (typeof raw !== "string" || raw.length > 30) return null;
  const parsed = parseScore(raw, MAX_SCORE * 10);
  return parsed.kind === "ok" && parsed.fraction !== null && parsed.score === score ? parsed.fraction : null;
}

function cleanCanvasValues(raw: unknown): GradeCategory["canvas"] {
  if (typeof raw !== "object" || raw === null) return null;
  const source = raw as Record<string, unknown>;
  return { name: text(source.name), weight: numberIn(source.weight, 0, MAX_WEIGHT), score: numberIn(source.score, 0, MAX_SCORE * 10) };
}

function cleanCategory(raw: unknown): GradeCategory | null {
  if (typeof raw !== "object" || raw === null) return null;
  const source = raw as Record<string, unknown>;
  const id = text(source.id, 80);
  if (!id) return null;
  const points = source.points as { earned?: unknown; possible?: unknown } | null | undefined;
  const earned = numberIn(points?.earned, 0, 1e6);
  const possible = numberIn(points?.possible, 0, 1e6);
  const score = numberIn(source.score, 0, MAX_SCORE * 10);
  return {
    id,
    name: text(source.name),
    weight: numberIn(source.weight, 0, MAX_WEIGHT),
    score,
    fraction: cleanFraction(source.fraction, score),
    points: earned !== null && possible !== null && possible > 0 ? { earned, possible } : null,
    fromCanvas: source.fromCanvas === true,
    canvas: cleanCanvasValues(source.canvas),
    edited: Array.isArray(source.edited) ? FIELDS.filter((field) => (source.edited as unknown[]).includes(field)) : [],
  };
}

// Repairs saved grades: well-formed classes only, each once.
export function sanitizeGrades(raw: unknown): GradeClass[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const classes: GradeClass[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const source = item as Record<string, unknown>;
    const id = text(source.id, 80);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const categories = Array.isArray(source.categories) ? source.categories.map(cleanCategory).filter((c): c is GradeCategory => c !== null) : [];
    classes.push({
      id,
      name: text(source.name) || "Class",
      canvasId: typeof source.canvasId === "string" && source.canvasId ? source.canvasId : null,
      overall: numberIn(source.overall, 0, MAX_SCORE * 10),
      letter: typeof source.letter === "string" ? source.letter.slice(0, 5) : null,
      categories: [...new Map(categories.map((c) => [c.id, c])).values()],
      removed: Array.isArray(source.removed) ? source.removed.filter((r): r is string => typeof r === "string") : [],
      hidden: source.hidden === true,
    });
  }
  return classes;
}

// Only well-formed classes from the extension's answer.
export function cleanFetched(raw: unknown): FetchedClass[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): FetchedClass[] => {
    const source = item as Record<string, unknown> | null;
    if (typeof source?.canvasId !== "string" || !source.canvasId) return [];
    const groups = Array.isArray(source.groups) ? source.groups : [];
    return [
      {
        canvasId: source.canvasId.slice(0, 40),
        code: text(source.code, 120),
        name: text(source.name, 120),
        overall: numberIn(source.overall, 0, MAX_SCORE * 10),
        letter: typeof source.letter === "string" ? source.letter.slice(0, 5) : null,
        groups: groups.flatMap((group) => {
          const g = group as Record<string, unknown> | null;
          if (typeof g?.id !== "string" || !g.id) return [];
          return [{ id: g.id.slice(0, 40), name: text(g.name), weight: numberIn(g.weight, 0, MAX_WEIGHT), earned: numberIn(g.earned, 0, 1e6) ?? 0, possible: numberIn(g.possible, 0, 1e6) ?? 0, graded: numberIn(g.graded, 0, 1e5) ?? 0 }];
        }),
      },
    ];
  });
}

// The same short class names the Assignments tab uses ("CS 124"), so colors match.
export function className(fetched: FetchedClass): string {
  return courseLabel(fetched.code || fetched.name) || fetched.name || "Class";
}

// Puts what Canvas says into the saved grades, keeping every field you corrected, categories you
// added, and categories you deleted. Classes no longer on Canvas (last semester's) are kept.
export function mergeFetched(saved: GradeClass[], fetched: FetchedClass[]): GradeClass[] {
  const result = [...saved];
  for (const course of fetched) {
    const id = `canvas-${course.canvasId}`;
    const index = result.findIndex((c) => c.id === id);
    const before = index >= 0 ? result[index] : null;
    const removed = before?.removed ?? [];
    const fromCanvas = course.groups
      .filter((group) => !removed.includes(`canvas-${group.id}`))
      .map((group): GradeCategory => {
        const categoryId = `canvas-${group.id}`;
        const old = before?.categories.find((c) => c.id === categoryId);
        const edited = old?.edited ?? [];
        const keep = (field: EditableField) => old !== undefined && edited.includes(field);
        const canvas = { name: group.name, weight: group.weight, score: group.possible > 0 ? round((group.earned / group.possible) * 100) : null };
        return {
          id: categoryId,
          name: keep("name") ? old!.name : canvas.name,
          weight: keep("weight") ? old!.weight : canvas.weight,
          score: keep("score") ? old!.score : canvas.score,
          fraction: keep("score") ? old!.fraction : null,
          points: group.possible > 0 ? { earned: round(group.earned), possible: round(group.possible) } : null,
          fromCanvas: true,
          canvas,
          edited,
        };
      });
    const yours = (before?.categories ?? []).filter((c) => !c.fromCanvas);
    const next: GradeClass = {
      id,
      name: before?.name ?? className(course),
      canvasId: course.canvasId,
      overall: course.overall,
      letter: course.letter,
      categories: [...fromCanvas, ...yours],
      removed,
      hidden: before?.hidden ?? false,
    };
    if (index >= 0) result[index] = next;
    else result.push(next);
  }
  return result;
}

// The usual scale (A is 93 and up, A- 90, B+ 87, …).
const LETTERS: [number, string][] = [
  [93, "A"],
  [90, "A-"],
  [87, "B+"],
  [83, "B"],
  [80, "B-"],
  [77, "C+"],
  [73, "C"],
  [70, "C-"],
  [67, "D+"],
  [63, "D"],
  [60, "D-"],
];

export function letterFor(percent: number): string {
  return LETTERS.find(([cutoff]) => percent >= cutoff)?.[1] ?? "F";
}

// Your grade from the categories: weighted by each category's percent when the class has weights
// (only categories with something graded count, the way Canvas's current grade works); otherwise by
// points; otherwise the plain average. null when nothing's graded.
export function workedOutGrade(gradeClass: GradeClass): number | null {
  const graded = gradeClass.categories.filter((c) => c.score !== null);
  if (gradeClass.categories.some((c) => (c.weight ?? 0) > 0)) {
    const counted = graded.filter((c) => (c.weight ?? 0) > 0);
    const total = counted.reduce((sum, c) => sum + c.weight!, 0);
    return total > 0 ? round(counted.reduce((sum, c) => sum + c.weight! * c.score!, 0) / total) : null;
  }
  if (graded.length === 0) return null;
  if (graded.every((c) => c.points !== null)) {
    const possible = graded.reduce((sum, c) => sum + c.points!.possible, 0);
    return round(graded.reduce((sum, c) => sum + (c.score! / 100) * c.points!.possible, 0) / (possible / 100));
  }
  return round(graded.reduce((sum, c) => sum + c.score!, 0) / graded.length);
}

export type ShownGrade = { percent: number; letter: string; from: "canvas" | "categories" } | null;

// The grade at the top of a class's card: Canvas's own when it shows one and you haven't changed
// anything, otherwise the one worked out from the categories.
export function shownGrade(gradeClass: GradeClass): ShownGrade {
  const changed = gradeClass.categories.some((c) => !c.fromCanvas || c.edited.length > 0) || gradeClass.removed.length > 0;
  if (gradeClass.overall !== null && !changed) {
    return { percent: gradeClass.overall, letter: gradeClass.letter ?? letterFor(gradeClass.overall), from: "canvas" };
  }
  const percent = workedOutGrade(gradeClass);
  return percent === null ? null : { percent, letter: letterFor(percent), from: "categories" };
}

// What the weights add up to, when the class has any (so you can tell a category is missing).
export function weightTotal(gradeClass: GradeClass): number | null {
  const weights = gradeClass.categories.map((c) => c.weight ?? 0);
  return weights.some((w) => w > 0) ? round(weights.reduce((sum, w) => sum + w, 0)) : null;
}

export function formatPercent(percent: number): string {
  return `${percent.toFixed(1)}%`;
}

// Changes one field of a category and remembers you changed it.
export function editCategory(gradeClass: GradeClass, categoryId: string, change: Partial<Pick<GradeCategory, EditableField | "fraction">>): GradeClass {
  return {
    ...gradeClass,
    categories: gradeClass.categories.map((c) => {
      if (c.id !== categoryId) return c;
      const fields = (Object.keys(change) as EditableField[]).filter((field) => FIELDS.includes(field));
      return { ...c, ...change, edited: c.fromCanvas ? [...new Set([...c.edited, ...fields])] : c.edited };
    }),
  };
}

// Puts Canvas's own name, weight, and score back for a category.
export function undoEdits(gradeClass: GradeClass, categoryId: string): GradeClass {
  return { ...gradeClass, categories: gradeClass.categories.map((c) => (c.id === categoryId && c.canvas ? { ...c, ...c.canvas, fraction: null, edited: [] } : c)) };
}

export function removeCategory(gradeClass: GradeClass, categoryId: string): GradeClass {
  const category = gradeClass.categories.find((c) => c.id === categoryId);
  return {
    ...gradeClass,
    categories: gradeClass.categories.filter((c) => c.id !== categoryId),
    removed: category?.fromCanvas ? [...new Set([...gradeClass.removed, categoryId])] : gradeClass.removed,
  };
}

export function newCategory(id: string, name: string): GradeCategory {
  return { id, name: name.trim().slice(0, MAX_NAME_LENGTH), weight: null, score: null, fraction: null, points: null, fromCanvas: false, canvas: null, edited: [] };
}

export function newClass(id: string, name: string): GradeClass {
  return { id, name: name.trim().slice(0, MAX_NAME_LENGTH), canvasId: null, overall: null, letter: null, categories: [], removed: [], hidden: false };
}
