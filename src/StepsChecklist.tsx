import { useState } from "react";
import type { FormEvent } from "react";
import ReorderList from "./ReorderList";
import type { Step } from "./steps/steps";
import { addStep, MAX_STEP_LENGTH, moveStep, removeStep, renameStep, stepProblem, stepProgress, toggleStep } from "./steps/steps";

// The open checklist under an assignment: check off, rename, reorder, delete, and add steps.
export function StepsChecklist({ title, steps, onChange }: { title: string; steps: Step[]; onChange: (steps: Step[]) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  function add(event: FormEvent) {
    event.preventDefault();
    const problem = stepProblem(steps, draft);
    if (problem) {
      setError(problem);
      return;
    }
    onChange(addStep(steps, draft, crypto.randomUUID()));
    setDraft("");
    setError("");
  }

  // Renames when the box loses focus; an empty or duplicate name puts the old one back.
  function rename(step: Step, text: string) {
    if (text.trim() === step.text) return;
    const problem = stepProblem(steps, text, step.id);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    onChange(renameStep(steps, step.id, text));
  }

  return (
    <div className="steps-checklist">
      {steps.length > 0 && (
        <ReorderList
          items={steps}
          keyOf={(step) => step.id}
          nameOf={(step) => step.text}
          onMove={(step, toIndex) => onChange(moveStep(steps, step.id, toIndex))}
          className="steps-list"
          itemClassName={(step) => (step.done ? "done" : "")}
          renderItem={(step) => (
            <>
              <input type="checkbox" checked={step.done} onChange={() => onChange(toggleStep(steps, step.id))} aria-label={`Mark “${step.text}” as ${step.done ? "not done" : "done"}`} />
              <input
                type="text"
                className="step-text"
                defaultValue={step.text}
                key={step.text}
                maxLength={MAX_STEP_LENGTH + 20}
                aria-label="Step"
                onBlur={(event) => {
                  rename(step, event.target.value);
                  if (stepProblem(steps, event.target.value, step.id)) event.target.value = step.text;
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
              <button type="button" className="icon-button" onClick={() => onChange(removeStep(steps, step.id))} aria-label={`Delete the step “${step.text}”`} title="Delete step">
                ×
              </button>
            </>
          )}
        />
      )}
      <form className="daily-add" onSubmit={add} noValidate>
        <input
          type="text"
          placeholder={steps.length === 0 ? `First step for “${title}”, e.g. Read 5.1` : "Add a step"}
          value={draft}
          maxLength={MAX_STEP_LENGTH + 20}
          aria-label="New step"
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
          autoFocus={steps.length === 0}
        />
        <button type="submit" className="small">
          Add
        </button>
      </form>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// "2 of 3 steps" with a small bar, shown on the row once an assignment has steps.
export function StepsProgress({ steps }: { steps: Step[] }) {
  const { done, total } = stepProgress(steps);
  return (
    <span className="steps-progress" title={`${done} of ${total} steps done`}>
      <span className="steps-bar" aria-hidden="true">
        <span style={{ width: `${(done / total) * 100}%` }} />
      </span>
      {done} of {total} steps
    </span>
  );
}

// Shown when every step is checked off but the assignment isn't: it never marks itself done.
export function AllStepsDone({ onMarkDone }: { onMarkDone: () => void }) {
  return (
    <p className="all-steps-done" role="status">
      All steps done. Mark the assignment done?{" "}
      <button type="button" className="small" onClick={onMarkDone}>
        Mark done
      </button>
    </p>
  );
}
