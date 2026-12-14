// 🎓 Grades tab (2026-11-13, Ryan's request): your grade in each class. Canvas classes are filled in
// by the Coursework extension when the tab opens (at most every 15 minutes) and on Refresh. When
// Canvas doesn't show an overall grade, it's worked out from the syllabus categories. Every name,
// weight, and score can be corrected, and corrections stay when Canvas is checked again.

import type { FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GradeCategory, GradeClass } from "./grades/grades";
import { editCategory, formatPercent, MAX_NAME_LENGTH, MAX_SCORE, MAX_WEIGHT, mergeFetched, newCategory, newClass, parseScore, removeCategory, shownGrade, undoEdits, weightTotal } from "./grades/grades";
import { requestGrades } from "./grades/requestGrades";
import { compareVersions, useExtensionStatus } from "./focus/extensionStatus";
import { isGuest } from "./guest";
import type { SectionOrder } from "./layout/tabs";
import type { GradeFont, GradeLook } from "./storage";
import { loadGrades, loadGradesCheckedAt, loadGradesFont, loadGradesLook, saveGrades, saveGradesCheckedAt, saveGradesFont, saveGradesLook } from "./storage";

const LOOKS: { id: GradeLook; label: string }[] = [
  { id: "cards", label: "Cards" },
  { id: "compact", label: "Compact" },
  { id: "bold", label: "Bold" },
];

const FONTS: { id: GradeFont; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "rounded", label: "Rounded" },
  { id: "typewriter", label: "Typewriter" },
  { id: "serif", label: "Serif" },
  { id: "handwritten", label: "Handwritten" },
];

// A row of buttons where one is chosen (the Look and Font pickers).
function ChoiceRow<T extends string>({ label, choices, chosen, onChoose }: { label: string; choices: { id: T; label: string }[]; chosen: T; onChoose: (id: T) => void }) {
  return (
    <div className="grouping" role="group" aria-label={`Grades ${label.toLowerCase()}`}>
      <span>{label}</span>
      {choices.map(({ id, label: name }) => (
        <button key={id} type="button" className={chosen === id ? "small" : "secondary small"} aria-pressed={chosen === id} onClick={() => onChoose(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

// A letter's band, which colors its badge: A green, B the accent, C amber, lower red.
function band(letter: string): string {
  return letter.startsWith("A") ? "a" : letter.startsWith("B") ? "b" : letter.startsWith("C") ? "c" : "low";
}

// A ring that fills to the grade (a full ring is 100%).
function GradeRing({ percent }: { percent: number }) {
  const radius = 26;
  const length = 2 * Math.PI * radius;
  const filled = Math.min(Math.max(percent, 0), 100) / 100;
  return (
    <svg className="grade-ring" viewBox="0 0 64 64" aria-hidden="true">
      <circle className="grade-ring-track" cx="32" cy="32" r={radius} />
      <circle className="grade-ring-fill" cx="32" cy="32" r={radius} strokeDasharray={`${filled * length} ${length}`} transform="rotate(-90 32 32)" />
    </svg>
  );
}

// Canvas is asked again when the tab opens if the last check was longer ago than this.
export const GRADES_RECHECK_MS = 15 * 60_000;

type CheckState = { kind: "idle" } | { kind: "checking" } | { kind: "error"; message: string } | { kind: "no-extension" };

// Grades need extension 1.9.0 or newer.
const GRADES_EXTENSION = "1.9.0";

interface GradesViewProps {
  active: boolean;
  classColorOf: (course: string) => string | undefined;
  sectionOrder: SectionOrder["grades"];
}

function newId(): string {
  return crypto.randomUUID();
}

function checkedTime(time: number): string {
  return new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// A number box that lets you type freely ("9", "92.", "") and saves only numbers in range.
function NumberField({ value, onChange, label, max }: { value: number | null; onChange: (value: number | null) => void; label: string; max: number }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === null ? "" : String(value));
  }, [value]);
  const parsed = text.trim() === "" ? null : Number(text);
  const valid = parsed === null || (Number.isFinite(parsed) && parsed >= 0 && parsed <= max);
  return (
    <span className="grade-number">
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step="any"
        value={text}
        aria-label={label}
        aria-invalid={!valid}
        title={valid ? undefined : `Enter a number from 0 to ${max}`}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setText(value === null ? "" : String(value));
        }}
        onChange={(event) => {
          setText(event.target.value);
          const next = event.target.value.trim() === "" ? null : Number(event.target.value);
          if (next === null || (Number.isFinite(next) && next >= 0 && next <= max)) onChange(next);
        }}
      />
      %{!valid && <span className="field-error grade-range">0–{max} only</span>}
    </span>
  );
}

// The score box: a percent ("92.5") or a fraction ("45/50"), which stays as typed with its percent
// beside it (2026-11-14, Ryan's request).
function ScoreField({ score, fraction, onChange, label }: { score: number | null; fraction: string | null; onChange: (score: number | null, fraction: string | null) => void; label: string }) {
  const saved = fraction ?? (score === null ? "" : String(score));
  const [text, setText] = useState(saved);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(saved);
  }, [saved]);
  const parsed = parseScore(text);
  const problem = parsed.kind !== "bad" ? "" : parsed.why === "range" ? `0–${MAX_SCORE} only` : "A number or a fraction like 45/50";
  return (
    <span className="grade-number">
      <input
        type="text"
        className="grade-score"
        value={text}
        maxLength={20}
        aria-label={label}
        aria-invalid={problem !== ""}
        title="A percent, or a fraction like 45/50"
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setText(saved);
        }}
        onChange={(event) => {
          setText(event.target.value);
          const next = parseScore(event.target.value);
          if (next.kind === "ok") onChange(next.score, next.fraction);
        }}
      />
      {parsed.kind === "ok" && parsed.fraction !== null && parsed.score !== null ? <span className="grade-fraction-percent">= {formatPercent(parsed.score)}</span> : "%"}
      {problem && <span className="field-error grade-range">{problem}</span>}
    </span>
  );
}

function CategoryRow({ category, onChange, onUndo, onRemove }: { category: GradeCategory; onChange: (change: Partial<GradeCategory>) => void; onUndo: () => void; onRemove: () => void }) {
  const name = category.name || "Category";
  return (
    <tr>
      <td>
        <input className="grade-name" value={category.name} maxLength={MAX_NAME_LENGTH} aria-label="Category name" placeholder="Category" onChange={(event) => onChange({ name: event.target.value })} />
        {category.fromCanvas && category.edited.length > 0 && (
          <span className="grade-edited">
            edited ·{" "}
            <button type="button" className="link-button" onClick={onUndo} aria-label={`Use Canvas's numbers for ${name}`}>
              Use Canvas&apos;s
            </button>
          </span>
        )}
      </td>
      <td>
        <NumberField value={category.weight} max={MAX_WEIGHT} label={`Weight of ${name}`} onChange={(weight) => onChange({ weight })} />
      </td>
      <td>
        <ScoreField score={category.score} fraction={category.fraction} label={`Your score in ${name}`} onChange={(score, fraction) => onChange({ score, fraction })} />
        {category.points && !category.edited.includes("score") && (
          <span className="grade-points">
            {category.points.earned} / {category.points.possible} pts
          </span>
        )}
      </td>
      <td>
        <button type="button" className="secondary small grade-remove" onClick={onRemove} aria-label={`Remove ${name}`}>
          ✕
        </button>
      </td>
    </tr>
  );
}

function ClassCard({ gradeClass, color, onChange, onRemove }: { gradeClass: GradeClass; color: string | undefined; onChange: (next: GradeClass) => void; onRemove: () => void }) {
  const [newName, setNewName] = useState("");
  const grade = shownGrade(gradeClass);
  const total = weightTotal(gradeClass);
  const fromCanvas = gradeClass.canvasId !== null;

  function addCategory(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    onChange({ ...gradeClass, categories: [...gradeClass.categories, newCategory(newId(), newName)] });
    setNewName("");
  }

  return (
    <li className={`grade-class ${color ?? ""}`} data-search-id={`grades:${gradeClass.id}`}>
      <div className="grade-class-header">
        <h3>{gradeClass.name}</h3>
        <div className="grade-overall">
          {grade ? (
            <>
              <span className={grade.percent >= 99.95 ? "grade-ring-wrap grade-ring-long" : "grade-ring-wrap"}>
                <GradeRing percent={grade.percent} />
                <strong>{formatPercent(grade.percent)}</strong>
              </span>{" "}
              <span className={`grade-letter grade-band-${band(grade.letter)}`}>{grade.letter}</span>
            </>
          ) : (
            <span className="status">No grades yet</span>
          )}
        </div>
      </div>
      {grade && (
        <div className="grade-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(grade.percent, 100)}%` }} />
        </div>
      )}
      <p className="grade-source">
        {grade?.from === "canvas"
          ? "From Canvas."
          : grade
            ? `Worked out from the categories below.${gradeClass.overall !== null && Math.abs(gradeClass.overall - grade.percent) >= 0.05 ? ` Canvas says ${formatPercent(gradeClass.overall)}.` : ""}`
            : fromCanvas
              ? "Nothing graded on Canvas yet."
              : "Add the categories from the syllabus with their weights, then your score in each."}
        {fromCanvas && gradeClass.overall === null && gradeClass.categories.length > 0 && " Canvas doesn't show an overall grade for this class."}
      </p>
      {total !== null && Math.abs(total - 100) >= 0.05 && <p className="grade-warning">The weights add up to {total}%, not 100%. Check the syllabus for a missing or wrong category.</p>}

      {gradeClass.categories.length > 0 && (
        <table className="grade-table">
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Weight</th>
              <th scope="col">Your score</th>
              <th scope="col">
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {gradeClass.categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                onChange={(change) => onChange(editCategory(gradeClass, category.id, change))}
                onUndo={() => onChange(undoEdits(gradeClass, category.id))}
                onRemove={() => onChange(removeCategory(gradeClass, category.id))}
              />
            ))}
          </tbody>
        </table>
      )}

      <form className="grade-add-category" onSubmit={addCategory}>
        <input value={newName} maxLength={MAX_NAME_LENGTH} onChange={(event) => setNewName(event.target.value)} placeholder="New category, like Exams" aria-label={`New category for ${gradeClass.name}`} />
        <button type="submit" className="secondary small" disabled={!newName.trim()}>
          + Add category
        </button>
        <button type="button" className="secondary small" onClick={onRemove}>
          {fromCanvas ? "Hide class" : "Delete class"}
        </button>
      </form>
    </li>
  );
}

export default function GradesView({ active, classColorOf, sectionOrder }: GradesViewProps) {
  const [classes, setClasses] = useState(loadGrades);
  const [checkedAt, setCheckedAt] = useState(loadGradesCheckedAt);
  const [check, setCheck] = useState<CheckState>({ kind: "idle" });
  const [notice, setNotice] = useState<{ message: string; undo?: GradeClass[] } | null>(null);
  const [newClassName, setNewClassName] = useState("");
  const [addError, setAddError] = useState("");
  const extension = useExtensionStatus();
  // Without a new enough extension, Canvas can't be asked, so the app says so right away instead of
  // waiting for an answer that won't come (fresh-eyes test, 2026-11-13).
  const extensionReady = (extension.kind === "current" || extension.kind === "outdated") && compareVersions(extension.version, GRADES_EXTENSION) >= 0;
  const extensionMissing = extension.kind === "missing" || extension.kind === "unsupported" || ((extension.kind === "current" || extension.kind === "outdated") && !extensionReady);
  const [showHidden, setShowHidden] = useState(false);
  const [look, setLook] = useState(loadGradesLook);
  const [font, setFont] = useState(loadGradesFont);
  const latest = useRef(classes);
  const checking = useRef(false);

  const update = useCallback((next: GradeClass[]) => {
    latest.current = next;
    setClasses(next);
    saveGrades(next);
  }, []);

  const refresh = useCallback(async () => {
    if (checking.current || isGuest()) return;
    checking.current = true;
    setCheck({ kind: "checking" });
    const answer = await requestGrades();
    checking.current = false;
    if (answer.kind === "ok") {
      update(mergeFetched(latest.current, answer.classes));
      const now = Date.now();
      setCheckedAt(now);
      saveGradesCheckedAt(now);
      setCheck({ kind: "idle" });
    } else {
      setCheck(answer.kind === "error" ? { kind: "error", message: answer.message } : { kind: "no-extension" });
    }
  }, [update]);

  // Checks Canvas on its own when the tab opens, unless it was checked recently.
  useEffect(() => {
    if (active && extensionReady && Date.now() - loadGradesCheckedAt() > GRADES_RECHECK_MS) void refresh();
  }, [active, extensionReady, refresh]);

  function changeClass(next: GradeClass) {
    update(latest.current.map((c) => (c.id === next.id ? next : c)));
  }

  function removeClass(gradeClass: GradeClass) {
    const before = latest.current;
    if (gradeClass.canvasId) {
      update(before.map((c) => (c.id === gradeClass.id ? { ...c, hidden: true } : c)));
      setNotice({ message: `Hid ${gradeClass.name}.`, undo: before });
    } else {
      update(before.filter((c) => c.id !== gradeClass.id));
      setNotice({ message: `Deleted ${gradeClass.name}.`, undo: before });
    }
  }

  function addClass(event: FormEvent) {
    event.preventDefault();
    const name = newClassName.trim();
    if (!name) return;
    const same = latest.current.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (same) {
      setAddError(same.hidden ? `${same.name} is already here but hidden. Show it from the hidden classes below the list.` : `${same.name} is already in your classes.`);
      return;
    }
    setAddError("");
    update([...latest.current, newClass(newId(), name)]);
    setNewClassName("");
    setNotice({ message: `Added ${name}. Add its categories from the syllabus.` });
  }

  const shown = classes.filter((c) => !c.hidden);
  const hidden = classes.filter((c) => c.hidden);
  const anyFromCanvas = classes.some((c) => c.canvasId !== null);

  const statusLine =
    check.kind === "checking" ? (
      <p className="status" role="status">
        Checking Canvas for your grades…
      </p>
    ) : check.kind === "error" ? (
      <p className="field-error" role="alert">
        {check.message}
      </p>
    ) : check.kind === "no-extension" || (check.kind === "idle" && extensionMissing && !isGuest()) ? (
      <p className="status" role="status">
        {anyFromCanvas
          ? "Canvas grades come from the Coursework extension on your computer; these are from its last check."
          : extension.kind === "current" || extension.kind === "outdated"
            ? `Your Coursework extension (${extension.version}) is too old to read grades. Update it to 1.9 or newer, or add classes yourself below.`
            : "To fill in grades from Canvas automatically, use the Coursework extension (version 1.9 or newer) in Edge or Chrome on a computer. You can still add classes yourself below."}
      </p>
    ) : checkedAt > 0 ? (
      <p className="status">Checked Canvas at {checkedTime(checkedAt)}.</p>
    ) : null;

  return (
    <div>
      <div className="header">
        <h2 className="view-title">Grades</h2>
        {!isGuest() && (
          <button type="button" className="secondary small" onClick={() => void refresh()} disabled={check.kind === "checking"}>
            Refresh
          </button>
        )}
      </div>
      {statusLine}
      {notice && (
        <div className="notice" role="status">
          <span>{notice.message}</span>
          {notice.undo && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                update(notice.undo!);
                setNotice(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {sectionOrder.map((section) =>
        section === "classes" ? (
          <section key="classes" className="section" aria-labelledby="grades-classes-title">
            <div className="section-header">
              <h2 id="grades-classes-title">
                Your classes <span className="count">{shown.length}</span>
              </h2>
            </div>
            {shown.length > 0 && (
              <>
                <ChoiceRow
                  label="Look"
                  choices={LOOKS}
                  chosen={look}
                  onChoose={(id) => {
                    setLook(id);
                    saveGradesLook(id);
                  }}
                />
                <ChoiceRow
                  label="Font"
                  choices={FONTS}
                  chosen={font}
                  onChoose={(id) => {
                    setFont(id);
                    saveGradesFont(id);
                  }}
                />
              </>
            )}
            {shown.length === 0 ? (
              <p className="status">{check.kind === "checking" ? "Looking for your classes on Canvas…" : "No classes yet. Classes from Canvas appear here on their own; add others (like OWL or CS 124) below."}</p>
            ) : (
              <ul className={`grade-classes grade-look-${look} grade-font-${font}`}>
                {shown.map((gradeClass) => (
                  <ClassCard key={gradeClass.id} gradeClass={gradeClass} color={classColorOf(gradeClass.name)} onChange={changeClass} onRemove={() => removeClass(gradeClass)} />
                ))}
              </ul>
            )}
            {hidden.length > 0 && (
              <div className="grade-hidden">
                <button type="button" className="link-button" onClick={() => setShowHidden(!showHidden)} aria-expanded={showHidden}>
                  {showHidden ? "Hide the hidden classes" : `${hidden.length} hidden ${hidden.length === 1 ? "class" : "classes"}`}
                </button>
                {showHidden && (
                  <ul>
                    {hidden.map((gradeClass) => (
                      <li key={gradeClass.id}>
                        {gradeClass.name}{" "}
                        <button type="button" className="link-button" onClick={() => changeClass({ ...gradeClass, hidden: false })}>
                          Show
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        ) : (
          <section key="add" className="section" aria-labelledby="grades-add-title">
            <div className="section-header">
              <h2 id="grades-add-title">Add a class</h2>
            </div>
            <form className="grade-add-class" onSubmit={addClass}>
              <input value={newClassName} maxLength={MAX_NAME_LENGTH} onChange={(event) => {
                  setNewClassName(event.target.value);
                  setAddError("");
                }}
                placeholder="Class name, like CHEM 102"
                aria-label="Class name"
                aria-invalid={addError !== ""}
              />
              <button type="submit" disabled={!newClassName.trim()}>
                Add class
              </button>
            </form>
            {addError && (
              <p className="field-error" role="alert">
                {addError}
              </p>
            )}
            <p className="help">For classes whose grades aren&apos;t on Canvas. Then add the syllabus categories, their weights, and your scores.</p>
          </section>
        ),
      )}
    </div>
  );
}
