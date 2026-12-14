import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { courseColorClasses } from "./courseColors";
import { savePhoto } from "./storage";
import { paletteFromPhoto, PhotoError, preparePhoto } from "./theme/photo";
import type { Appearance, NamedTheme, Palette, ThemeColors, ThemeField, ThemeSettings, ThemeTab } from "./theme/theme";
import {
  addCustomTheme,
  applyNamedTheme,
  colorsForTab,
  EMPTY_THEME,
  isHexColor,
  MAX_PHOTO_FADE,
  MAX_THEME_NAME_LENGTH,
  parseHexColor,
  PATTERNS,
  isPattern,
  PRESETS,
  removeCustomTheme,
  THEME_FIELDS,
  THEME_TABS,
  themeNameProblem,
} from "./theme/theme";

type Scope = "all" | ThemeTab;

const TAB_LABELS: Record<ThemeTab, string> = { assignments: "Assignments", email: "Email", focus: "Focus", study: "Study", grades: "Grades", weather: "Weather" };

// The CSS variable that shows each field's current color.
const FIELD_VARIABLES: Record<ThemeField, string> = {
  header: "--navy",
  highlight: "--orange",
  accent: "--accent",
  background: "--bg",
  card: "--surface",
};

// The color the page is using right now, so pickers start from what you see.
function currentColor(variable: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return isHexColor(value) ? value : "#888888";
}

interface ThemeEditorProps {
  theme: ThemeSettings;
  onChange: (theme: ThemeSettings) => void;
  photo: string | null;
  onPhotoChange: (photo: string | null) => void;
  courses: string[];
  currentTab: ThemeTab;
  // Whether the app is dark right now.
  dark: boolean;
  onClose: () => void;
}

export default function ThemeEditor({ theme, onChange, photo, onPhotoChange, courses, currentTab, dark, onClose }: ThemeEditorProps) {
  const [scope, setScope] = useState<Scope>("all");
  // Which colors the pickers change: the light ones or the dark ones. Follows what's showing, so
  // switching to light or dark also switches what you're editing.
  const [editingDark, setEditingDark] = useState(dark);
  useEffect(() => setEditingDark(dark), [dark]);
  const palette: Palette = editingDark ? theme.dark : { all: theme.all, tabs: theme.tabs };
  const [themeName, setThemeName] = useState("");
  const [nameError, setNameError] = useState("");
  const [customNotice, setCustomNotice] = useState<{ message: string; undo?: ThemeSettings } | null>(null);
  // The theme from before "Reset everything", so it can be brought back.
  const [resetUndo, setResetUndo] = useState<ThemeSettings | null>(null);
  const [photoStatus, setPhotoStatus] = useState<{ kind: "idle" | "working" | "error" | "done"; message?: string }>({ kind: "idle" });
  const photoInput = useRef<HTMLInputElement>(null);
  const scopeColors: ThemeColors = scope === "all" ? palette.all : (palette.tabs[scope] ?? {});
  const courseSlots = courseColorClasses(courses);

  function setScopeColors(colors: ThemeColors) {
    const next: Palette = scope === "all" ? { ...palette, all: colors } : { ...palette, tabs: { ...palette.tabs, [scope]: colors } };
    onChange(editingDark ? { ...theme, dark: next } : { ...theme, ...next });
  }

  function setAppearance(changes: Partial<Appearance>) {
    onChange({ ...theme, appearance: { ...theme.appearance, ...changes } });
  }

  function setField(field: ThemeField, color: string | undefined) {
    const next = { ...scopeColors };
    if (color) {
      next[field] = color;
    } else {
      delete next[field];
    }
    setScopeColors(next);
  }

  function setPattern(key: "pagePattern" | "headerPattern", value: string) {
    const next = { ...scopeColors };
    if (isPattern(value) && value !== "none") {
      next[key] = value;
    } else if (scope === "all") {
      delete next[key];
    } else {
      // On a single tab, "None" turns off a pattern the other tabs have.
      next[key] = "none";
    }
    setScopeColors(next);
  }

  function setClassColor(course: string, color: string | undefined) {
    const classes = { ...theme.classes };
    if (color) {
      classes[course] = color;
    } else {
      delete classes[course];
    }
    onChange({ ...theme, classes });
  }

  // While editing one tab, show that tab's colors, falling back to the all-tabs ones.
  const shownColors = scope === "all" ? (editingDark ? colorsForTab(theme, currentTab, true) : theme.all) : colorsForTab(theme, scope, editingDark);

  // Saves every color as it looks now, including ones left at the default.
  function saveCustom(event: FormEvent) {
    event.preventDefault();
    const problem = themeNameProblem(themeName, theme);
    if (problem) {
      setNameError(problem);
      return;
    }
    const fieldColors = Object.fromEntries(THEME_FIELDS.map(({ key }) => [key, shownColors[key] ?? currentColor(FIELD_VARIABLES[key])])) as Record<ThemeField, string>;
    const { pagePattern, headerPattern, patternColor } = shownColors;
    onChange(addCustomTheme(theme, themeName, { ...fieldColors, pagePattern, headerPattern, patternColor }));
    setCustomNotice({ message: `Saved “${themeName.trim()}”. It's now with your themes.` });
    setThemeName("");
    setNameError("");
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoStatus({ kind: "working", message: "Adding your photo…" });
    try {
      const dataUrl = await preparePhoto(file);
      if (!savePhoto(dataUrl)) {
        setPhotoStatus({ kind: "error", message: "Your browser doesn't have room to save this photo. Try a smaller picture." });
        return;
      }
      onPhotoChange(dataUrl);
      setPhotoStatus({ kind: "done", message: "Photo added. Use Fade if text is hard to read, or match the colors to it." });
    } catch (error) {
      setPhotoStatus({ kind: "error", message: error instanceof PhotoError ? error.message : "Something went wrong reading that picture." });
    } finally {
      // Lets the same file be chosen again later.
      if (photoInput.current) photoInput.current.value = "";
    }
  }

  async function matchColorsToPhoto() {
    if (!photo) return;
    try {
      setScopeColors({ ...scopeColors, ...(await paletteFromPhoto(photo)) });
      const what = scope === "all" ? "the theme's colors" : `the ${TAB_LABELS[scope]} tab's colors`;
      setPhotoStatus({ kind: "done", message: `Matched ${what} to your photo.` });
    } catch {
      setPhotoStatus({ kind: "error", message: "Couldn't read the photo's colors." });
    }
  }

  function removePhoto() {
    savePhoto(null);
    onPhotoChange(null);
    setPhotoStatus({ kind: "done", message: "Photo removed." });
  }

  function deleteCustom(name: string) {
    setCustomNotice({ message: `Deleted “${name}”.`, undo: theme });
    onChange(removeCustomTheme(theme, name));
  }

  function themeButton(namedTheme: NamedTheme) {
    return (
      <button type="button" className="secondary small preset" onClick={() => onChange(applyNamedTheme(theme, namedTheme.colors, scope))}>
        <span className="swatches" aria-hidden="true">
          <span style={{ background: namedTheme.colors.header }} />
          <span style={{ background: namedTheme.colors.highlight }} />
          <span style={{ background: namedTheme.colors.accent }} />
        </span>
        {namedTheme.name}
      </button>
    );
  }

  return (
    <section className="theme-editor" aria-labelledby="theme-editor-title">
      <div className="section-header">
        <h2 id="theme-editor-title">Customize theme</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>

      <h3>Light / dark</h3>
      <div className="appearance" role="radiogroup" aria-label="Light or dark">
        {(
          [
            ["light", "Always light"],
            ["dark", "Always dark"],
            ["auto", "Automatic"],
          ] as const
        ).map(([mode, label]) => (
          <label key={mode} className="checkbox">
            <input type="radio" name="appearance-mode" checked={theme.appearance.mode === mode} onChange={() => setAppearance({ mode })} />
            {label}
          </label>
        ))}
      </div>
      {theme.appearance.mode === "auto" && (
        <div className="appearance-auto">
          <label className="checkbox">
            <input type="radio" name="appearance-auto" checked={theme.appearance.autoBy === "system"} onChange={() => setAppearance({ autoBy: "system" })} />
            Follow my computer
          </label>
          <label className="checkbox appearance-times">
            <input type="radio" name="appearance-auto" checked={theme.appearance.autoBy === "time"} onChange={() => setAppearance({ autoBy: "time" })} />
            Dark from
            <input
              type="time"
              value={theme.appearance.darkFrom}
              aria-label="Dark mode starts at"
              onChange={(event) => event.target.value && setAppearance({ autoBy: "time", darkFrom: event.target.value })}
            />
            to
            <input
              type="time"
              value={theme.appearance.darkTo}
              aria-label="Dark mode ends at"
              onChange={(event) => event.target.value && setAppearance({ autoBy: "time", darkTo: event.target.value })}
            />
          </label>
        </div>
      )}
      <p className="help">Right now the app is {dark ? "dark" : "light"}.</p>

      <div className="theme-scope">
        <span id="editing-mode-label">Edit colors for</span>
        <span className="mode-switch" role="group" aria-labelledby="editing-mode-label">
          <button type="button" className={editingDark ? "secondary small" : "small"} aria-pressed={!editingDark} onClick={() => setEditingDark(false)}>
            ☀️ Light
          </button>
          <button type="button" className={editingDark ? "small" : "secondary small"} aria-pressed={editingDark} onClick={() => setEditingDark(true)}>
            🌙 Dark
          </button>
        </span>
      </div>
      {editingDark !== dark && (
        <p className="help">
          You're changing the {editingDark ? "dark" : "light"} colors. You'll see them when the app is {editingDark ? "dark" : "light"}.
        </p>
      )}
      {editingDark && Object.keys(scopeColors).length === 0 && (
        <p className="help">No dark colors chosen{scope === "all" ? "" : " for this tab"}, so dark mode uses the built-in dark colors with your theme's accent and highlight.</p>
      )}

      <div className="theme-scope">
        <label htmlFor="theme-scope">Edit theme for</label>
        <select id="theme-scope" value={scope} onChange={(event) => setScope(event.target.value as Scope)}>
          <option value="all">All tabs</option>
          {THEME_TABS.map((tab) => (
            <option key={tab} value={tab}>
              {TAB_LABELS[tab]} tab only{tab === currentTab ? " (open now)" : ""}
            </option>
          ))}
        </select>
      </div>
      {scope !== "all" && (
        <p className="help">
          Colors you change here apply only to the {TAB_LABELS[scope]} tab. Others match "All tabs".
          {scope !== currentTab && ` Switch to the ${TAB_LABELS[scope]} tab to see them.`}
        </p>
      )}

      <h3>Presets</h3>
      <div className="presets">
        {PRESETS.map((preset) => (
          <span key={preset.name}>{themeButton(preset)}</span>
        ))}
      </div>

      <div className="custom-themes">
        <h3>Your themes</h3>
        {theme.custom.length === 0 ? (
          <p className="help">Pick colors below, then name them here to save your own theme.</p>
        ) : (
          <div className="presets">
            {theme.custom.map((custom) => (
              <span key={custom.name} className="custom-theme">
                {themeButton(custom)}
                <button type="button" className="icon-button" onClick={() => deleteCustom(custom.name)} aria-label={`Delete the theme “${custom.name}”`}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <form className="daily-add" onSubmit={saveCustom} noValidate>
          <label htmlFor="theme-name" className="visually-hidden">
            Name for your theme
          </label>
          <input
            id="theme-name"
            type="text"
            placeholder="Name these colors, e.g. Night study"
            value={themeName}
            maxLength={MAX_THEME_NAME_LENGTH + 10}
            onChange={(event) => {
              setThemeName(event.target.value);
              setNameError("");
            }}
            aria-invalid={nameError !== ""}
            aria-describedby={nameError ? "theme-name-error" : undefined}
          />
          <button type="submit" className="small">
            Save as my theme
          </button>
        </form>
        {nameError && (
          <p id="theme-name-error" className="field-error">
            {nameError}
          </p>
        )}
        {customNotice && (
          <p className="daily-undo" role="status">
            {customNotice.message}{" "}
            {customNotice.undo && (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  onChange(customNotice.undo!);
                  setCustomNotice(null);
                }}
              >
                Undo
              </button>
            )}
          </p>
        )}
      </div>

      <h3>Background photo</h3>
      <div className="photo-section">
        {photo && <img className="photo-preview" src={photo} alt="Your background photo" />}
        <div className="photo-controls">
          <div className="presets">
            <button type="button" className="small" onClick={() => photoInput.current?.click()} disabled={photoStatus.kind === "working"}>
              {photo ? "Change photo" : "Choose a photo"}
            </button>
            {photo && (
              <>
                <button type="button" className="secondary small" onClick={() => void matchColorsToPhoto()}>
                  Match colors to my photo
                </button>
                <button type="button" className="secondary small" onClick={removePhoto}>
                  Remove photo
                </button>
              </>
            )}
          </div>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => void choosePhoto(event.target.files?.[0])}
          />
          {photo && (
            <div className="photo-fade">
              <label htmlFor="photo-fade">Fade photo: {theme.photoFade}%</label>
              <input
                id="photo-fade"
                type="range"
                min={0}
                max={MAX_PHOTO_FADE}
                step={5}
                value={theme.photoFade}
                onChange={(event) => onChange({ ...theme, photoFade: Number(event.target.value) })}
              />
            </div>
          )}
          {photoStatus.message && (
            <p className={photoStatus.kind === "error" ? "field-error" : "help"} role={photoStatus.kind === "error" ? "alert" : "status"}>
              {photoStatus.message}
            </p>
          )}
          <p className="help">The photo is used on every tab and stays in this browser. It isn't uploaded anywhere.</p>
        </div>
      </div>

      <h3>Colors</h3>
      <p className="help">Click a square for the full color picker, or type a hex code (#ff5f05), a color name (teal), or rgb(255, 95, 5).</p>
      <div className="theme-fields">
        {THEME_FIELDS.map(({ key, label }) => (
          <ColorField
            key={key}
            id={`theme-${key}`}
            label={label}
            value={shownColors[key] ?? currentColor(FIELD_VARIABLES[key])}
            onChange={(color) => setField(key, color)}
            resetLabel={scopeColors[key] ? (scope === "all" ? "Reset" : "Same as all tabs") : undefined}
            onReset={() => setField(key, undefined)}
          />
        ))}
      </div>

      <h3>Patterns</h3>
      <div className="theme-fields">
        {(
          [
            ["pagePattern", "Page pattern"],
            ["headerPattern", "Header pattern"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="theme-field pattern-field">
            <label htmlFor={`theme-${key}`}>{label}</label>
            <select id={`theme-${key}`} value={shownColors[key] ?? "none"} onChange={(event) => setPattern(key, event.target.value)}>
              {PATTERNS.map((pattern) => (
                <option key={pattern.id} value={pattern.id}>
                  {pattern.label}
                </option>
              ))}
            </select>
          </div>
        ))}
        <ColorField
          id="theme-patternColor"
          label="Pattern color"
          value={shownColors.patternColor ?? "#888888"}
          automatic={!shownColors.patternColor}
          onChange={(color) => setScopeColors({ ...scopeColors, patternColor: color })}
          resetLabel={scopeColors.patternColor ? "Automatic" : undefined}
          onReset={() => {
            const next = { ...scopeColors };
            delete next.patternColor;
            setScopeColors(next);
          }}
        />
      </div>

      {courseSlots.size > 0 && (
        <>
          <h3>Class colors</h3>
          <div className="theme-fields">
            {[...courseSlots.entries()].map(([course, slot]) => (
              <ColorField
                key={course}
                id={`theme-class-${slot}-${course.replace(/\W+/g, "-")}`}
                label={course}
                value={theme.classes[course] ?? currentColor(`--${slot.replace("course-", "")}`)}
                onChange={(color) => setClassColor(course, color)}
                resetLabel={theme.classes[course] ? "Reset" : undefined}
                onReset={() => setClassColor(course, undefined)}
              />
            ))}
          </div>
        </>
      )}

      <div className="theme-footer">
        {scope !== "all" && (
          <button type="button" className="secondary small" onClick={() => setScopeColors({})}>
            Reset the {TAB_LABELS[scope]} tab
          </button>
        )}
        <button
          type="button"
          className="secondary small"
          onClick={() => {
            setResetUndo(theme);
            onChange({ ...EMPTY_THEME, appearance: theme.appearance });
          }}
        >
          Reset everything to the default theme
        </button>
      </div>
      {resetUndo && (
        <p className="daily-undo" role="status">
          Reset to the default theme{resetUndo.custom.length > 0 ? ` and removed your ${resetUndo.custom.length} saved theme${resetUndo.custom.length === 1 ? "" : "s"}` : ""}.{" "}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              onChange(resetUndo);
              setResetUndo(null);
            }}
          >
            Undo
          </button>
        </p>
      )}
    </section>
  );
}

// Turns any color the browser understands ("teal", "rgb(255, 95, 5)") into a hex code.
function cssColorToHex(text: string): string | null {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    return null;
  }
  const sentinel = "#010203";
  context.fillStyle = sentinel;
  context.fillStyle = text.trim();
  const result = context.fillStyle;
  return isHexColor(result) && (result !== sentinel || text.trim().toLowerCase() === sentinel) ? result : null;
}

interface ColorFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (color: string) => void;
  resetLabel?: string;
  onReset: () => void;
  // True when no color is chosen yet, so the box says "Automatic" instead of a made-up color.
  automatic?: boolean;
}

// A color square that opens the full picker, plus a box for typing an exact color.
function ColorField({ id, label, value, onChange, resetLabel, onReset, automatic = false }: ColorFieldProps) {
  const shown = automatic ? "" : value;
  const [draft, setDraft] = useState(shown);
  const [lastShown, setLastShown] = useState(shown);
  const [error, setError] = useState(false);
  if (shown !== lastShown) {
    setLastShown(shown);
    setDraft(shown);
    setError(false);
  }

  function commit() {
    if (draft.trim() === "" || draft === shown) {
      setDraft(shown);
      setError(false);
      return;
    }
    const color = parseHexColor(draft) ?? cssColorToHex(draft);
    if (color) {
      onChange(color);
      setError(false);
    } else {
      setError(true);
    }
  }

  return (
    <div className="theme-field color-field">
      <input id={id} type="color" value={value} onChange={(event) => onChange(event.target.value)} />
      <div className="color-field-text">
        <label htmlFor={id}>{label}</label>
        <input
          type="text"
          className="color-text"
          value={draft}
          placeholder={automatic ? "Automatic" : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(false);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
          aria-label={`${label}: type a color`}
          aria-invalid={error}
          spellCheck={false}
        />
        {error && <span className="field-error color-error">Not a color. Try #ff5f05 or teal.</span>}
      </div>
      {resetLabel && (
        <button type="button" className="link-button" onClick={onReset}>
          {resetLabel}
        </button>
      )}
    </div>
  );
}
