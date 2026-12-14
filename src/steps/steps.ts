// Steps: a small checklist that breaks one assignment into parts ("Read 5.1", "Problems 1–10").

export interface Step {
  id: string;
  text: string;
  done: boolean;
}

// Each assignment's steps, keyed by assignment id (each week of a repeating one has its own id).
export type StepLists = Record<string, Step[]>;

export const MAX_STEPS = 20;
export const MAX_STEP_LENGTH = 100;

export function stepProblem(steps: Step[], text: string, ignoreId?: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return "Type a step first.";
  if (trimmed.length > MAX_STEP_LENGTH) return `Keep each step under ${MAX_STEP_LENGTH} characters.`;
  if (steps.some((step) => step.id !== ignoreId && step.text.toLowerCase() === trimmed.toLowerCase())) return "That step is already on the list.";
  if (!ignoreId && steps.length >= MAX_STEPS) return `An assignment can have up to ${MAX_STEPS} steps.`;
  return null;
}

export function addStep(steps: Step[], text: string, id: string): Step[] {
  return [...steps, { id, text: text.trim(), done: false }];
}

export function toggleStep(steps: Step[], id: string): Step[] {
  return steps.map((step) => (step.id === id ? { ...step, done: !step.done } : step));
}

export function renameStep(steps: Step[], id: string, text: string): Step[] {
  return steps.map((step) => (step.id === id ? { ...step, text: text.trim() } : step));
}

export function moveStep(steps: Step[], id: string, toIndex: number): Step[] {
  const step = steps.find((other) => other.id === id);
  if (!step) return steps;
  const rest = steps.filter((other) => other.id !== id);
  rest.splice(Math.max(0, Math.min(rest.length, toIndex)), 0, step);
  return rest;
}

export function removeStep(steps: Step[], id: string): Step[] {
  return steps.filter((step) => step.id !== id);
}

export function stepProgress(steps: Step[]): { done: number; total: number } {
  return { done: steps.filter((step) => step.done).length, total: steps.length };
}

// The first step not checked off yet, or undefined when there are none left.
export function nextStep(steps: Step[]): Step | undefined {
  return steps.find((step) => !step.done);
}

// Sets one assignment's steps, dropping the entry when it has none.
export function withSteps(lists: StepLists, assignmentId: string, steps: Step[]): StepLists {
  const next = { ...lists };
  if (steps.length > 0) next[assignmentId] = steps;
  else delete next[assignmentId];
  return next;
}

export function sanitizeStepLists(raw: unknown): StepLists {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const result: StepLists = {};
  for (const [assignmentId, value] of Object.entries(raw)) {
    if (!Array.isArray(value)) continue;
    const steps = value
      .filter((step): step is Step => typeof step?.id === "string" && typeof step.text === "string" && step.text.trim() !== "" && typeof step.done === "boolean")
      .map((step) => ({ id: step.id, text: step.text.trim().slice(0, MAX_STEP_LENGTH), done: step.done }))
      .slice(0, MAX_STEPS);
    if (steps.length > 0) result[assignmentId] = steps;
  }
  return result;
}
