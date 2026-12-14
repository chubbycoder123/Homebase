// User-chosen themes: colors for every tab, optional overrides for single tabs, and a color
// per class. Turned into CSS variables (see styles.css) that replace the defaults.

export const THEME_TABS = ["assignments", "email", "focus", "study", "grades", "weather"] as const;
export type ThemeTab = (typeof THEME_TABS)[number];

export const THEME_FIELDS = [
  { key: "header", label: "Header" },
  { key: "highlight", label: "Highlight (tab underline)" },
  { key: "accent", label: "Buttons and links" },
  { key: "background", label: "Page background" },
  { key: "card", label: "Cards" },
] as const;
export type ThemeField = (typeof THEME_FIELDS)[number]["key"];

export const PATTERNS = [
  { id: "none", label: "None" },
  { id: "dots", label: "Dots" },
  { id: "grid", label: "Grid" },
  { id: "stripes", label: "Diagonal stripes" },
  { id: "checkers", label: "Checkers" },
  { id: "waves", label: "Waves" },
] as const;
export type PatternId = (typeof PATTERNS)[number]["id"];

interface ThemeExtras {
  pagePattern?: PatternId;
  headerPattern?: PatternId;
  // Optional color for the patterns; without it they use a soft shade that matches.
  patternColor?: string;
}

export type ThemeColors = Partial<Record<ThemeField, string>> & ThemeExtras;

export interface NamedTheme {
  name: string;
  colors: Record<ThemeField, string> & ThemeExtras;
}

// Light or dark: always one, or automatic (following the computer, or dark between two times).
export type ColorMode = "light" | "dark" | "auto";

export interface Appearance {
  mode: ColorMode;
  autoBy: "system" | "time";
  darkFrom: string; // HH:MM
  darkTo: string; // HH:MM
}

// Following the computer is how the app worked before the setting existed.
export const DEFAULT_APPEARANCE: Appearance = { mode: "auto", autoBy: "system", darkFrom: "19:00", darkTo: "07:00" };

// The colors chosen for one mode: for all tabs, and for single tabs.
export interface Palette {
  all: ThemeColors;
  tabs: Partial<Record<ThemeTab, ThemeColors>>;
}

export interface ThemeSettings {
  all: ThemeColors;
  tabs: Partial<Record<ThemeTab, ThemeColors>>;
  // Separate colors for dark mode. Where none are chosen, dark mode uses its built-in colors.
  dark: Palette;
  appearance: Appearance;
  classes: Record<string, string>;
  // Themes the user made and named, shown next to the presets.
  custom: NamedTheme[];
  // How much the page background color covers a background photo, 0–90 (%), so text stays readable.
  photoFade: number;
}

export const DEFAULT_PHOTO_FADE = 35;
export const MAX_PHOTO_FADE = 90;
export const EMPTY_THEME: ThemeSettings = { all: {}, tabs: {}, dark: { all: {}, tabs: {} }, appearance: DEFAULT_APPEARANCE, classes: {}, custom: [], photoFade: DEFAULT_PHOTO_FADE };
export const MAX_THEME_NAME_LENGTH = 30;
const MAX_CUSTOM_THEMES = 12;

export const PRESETS: NamedTheme[] = [
  { name: "Illinois", colors: { header: "#13294b", highlight: "#ff5f05", accent: "#1d4f91", background: "#f3f5f9", card: "#ffffff" } },
  { name: "Ocean", colors: { header: "#0b3954", highlight: "#00b4d8", accent: "#0077b6", background: "#eef6fa", card: "#ffffff" } },
  { name: "Forest", colors: { header: "#1b4332", highlight: "#95d5b2", accent: "#2d6a4f", background: "#f1f6f2", card: "#ffffff" } },
  { name: "Sunset", colors: { header: "#5b1a3b", highlight: "#ff8c42", accent: "#c2185b", background: "#fdf3ef", card: "#ffffff" } },
  { name: "Lavender", colors: { header: "#3c2a6b", highlight: "#c3a6ff", accent: "#6a4fc8", background: "#f5f2fb", card: "#ffffff" } },
  { name: "Midnight", colors: { header: "#0b1020", highlight: "#7aa2ff", accent: "#7aa2ff", background: "#0f1522", card: "#182133" } },
];

// The built-in card colors (--surface in styles.css), for themes that don't choose one.
export const DEFAULT_LIGHT_CARD = "#ffffff";
export const DEFAULT_DARK_CARD = "#182133";

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}

export function isPattern(value: unknown): value is PatternId {
  return PATTERNS.some((pattern) => pattern.id === value);
}

// Reads a typed hex code: "#ff5f05", "ff5f05", "#f50", or "f50". Returns "#rrggbb" or null.
export function parseHexColor(text: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) {
    return null;
  }
  const digits = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join("") : match[1];
  return `#${digits.toLowerCase()}`;
}

// The CSS background layers for a pattern, drawn in the given ink color.
export function patternLayers(pattern: PatternId, ink: string): string | null {
  const layers: Record<Exclude<PatternId, "none">, string> = {
    dots: `radial-gradient(${ink} 1.6px, transparent 1.8px) 0 0 / 18px 18px`,
    grid: `linear-gradient(${ink} 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, ${ink} 1px, transparent 1px) 0 0 / 24px 24px`,
    stripes: `repeating-linear-gradient(45deg, ${ink} 0 2px, transparent 2px 14px)`,
    checkers: `conic-gradient(${ink} 25%, transparent 0 50%, ${ink} 0 75%, transparent 0) 0 0 / 32px 32px`,
    waves: `radial-gradient(circle at 50% 100%, transparent 8px, ${ink} 9px 10px, transparent 11px) 0 0 / 24px 12px`,
  };
  return pattern === "none" ? null : layers[pattern];
}

// How bright a color looks (WCAG relative luminance, 0 = black, 1 = white).
export function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function isLight(hex: string): boolean {
  return luminance(hex) > 0.4;
}

// WCAG contrast between two colors: 1 (the same) to 21 (black on white).
export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

const DARK_TEXT = "#0b1220";
const LIGHT_TEXT = "#ffffff";

// Dark or white text, whichever is easier to read on the color.
export function readableTextOn(hex: string): string {
  return contrastRatio(hex, DARK_TEXT) >= contrastRatio(hex, LIGHT_TEXT) ? DARK_TEXT : LIGHT_TEXT;
}

// Buttons need 3:1 against the cards to stand out (WCAG's level for controls).
export const MIN_BUTTON_CONTRAST = 3;

// The color darkened (on light cards) or lightened (on dark cards) just enough to stand out from
// the cards. Colors that already stand out are unchanged.
export function standOutFrom(color: string, card: string): string {
  const toward = isLight(card) ? "#000000" : "#ffffff";
  for (let amount = 0; amount < 1; amount += 0.05) {
    const shown = mixHex(color, toward, amount);
    if (contrastRatio(shown, card) >= MIN_BUTTON_CONTRAST) return shown;
  }
  return toward;
}

// Every variable a theme might set, so ones that are no longer chosen can be cleared.
export const THEME_VARIABLES = [
  "--navy", "--header-text", "--orange", "--accent", "--accent-text", "--accent-soft",
  "--bg", "--surface", "--surface-muted", "--text", "--muted", "--border",
  "--c0", "--c1", "--c2", "--c3", "--c4", "--c5", "--c6", "--c7",
  "--page-background", "--header-background",
];

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Whether the app should be dark right now. The time window can run past midnight (7 PM to 7 AM).
export function isDarkNow(appearance: Appearance, now: Date, computerIsDark: boolean): boolean {
  if (appearance.mode !== "auto") return appearance.mode === "dark";
  if (appearance.autoBy === "system") return computerIsDark;
  const from = minutesOf(appearance.darkFrom);
  const to = minutesOf(appearance.darkTo);
  const minute = now.getHours() * 60 + now.getMinutes();
  return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
}

// Mixes a color toward another: amount 0 keeps a, 1 gives b.
export function mixHex(a: string, b: string, amount: number): string {
  const channel = (hex: string, start: number) => parseInt(hex.slice(start, start + 2), 16);
  const mixed = [1, 3, 5].map((start) => Math.round(channel(a, start) + (channel(b, start) - channel(a, start)) * amount));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

// A theme without dark colors keeps its highlight, patterns, and a lighter accent (so links stay
// readable on dark cards); everything else uses the built-in dark colors.
function darkFallback(colors: ThemeColors | undefined): ThemeColors {
  if (!colors) return {};
  const { highlight, accent, pagePattern, headerPattern, patternColor } = colors;
  const result: ThemeColors = { highlight, pagePattern, headerPattern, patternColor };
  if (accent) result.accent = luminance(accent) < 0.25 ? mixHex(accent, "#ffffff", 0.45) : accent;
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined)) as ThemeColors;
}

function hasColors(colors: ThemeColors | undefined): boolean {
  return colors !== undefined && Object.keys(colors).length > 0;
}

// The colors in effect on a tab: that tab's own choices, then the "all tabs" choices. In dark
// mode, each uses its dark colors if any were chosen, and otherwise the light ones adapted.
export function colorsForTab(settings: ThemeSettings, tab: ThemeTab, dark = false): ThemeColors {
  if (!dark) return { ...settings.all, ...settings.tabs[tab] };
  const all = hasColors(settings.dark.all) ? settings.dark.all : darkFallback(settings.all);
  const single = hasColors(settings.dark.tabs[tab]) ? settings.dark.tabs[tab] : darkFallback(settings.tabs[tab]);
  return { ...all, ...single };
}

// courseClasses maps each class to its color slot ("course-c3"), as courseColors.ts assigns them.
// photo is a background picture (as a data: URL) for every tab, or null for none.
export function themeVariables(settings: ThemeSettings, tab: ThemeTab, courseClasses: Map<string, string>, photo: string | null = null, dark = false): Record<string, string> {
  const colors = colorsForTab(settings, tab, dark);
  const variables: Record<string, string> = {};
  if (colors.header) {
    variables["--navy"] = colors.header;
    variables["--header-text"] = isLight(colors.header) ? "#13294b" : "#ffffff";
  }
  if (colors.highlight) {
    variables["--orange"] = colors.highlight;
  }
  if (colors.accent) {
    // The saved color stays as chosen; only how it shows changes if it blends into the cards.
    const accent = standOutFrom(colors.accent, colors.card ?? (dark ? DEFAULT_DARK_CARD : DEFAULT_LIGHT_CARD));
    variables["--accent"] = accent;
    variables["--accent-text"] = readableTextOn(accent);
    variables["--accent-soft"] = `color-mix(in srgb, ${accent} 15%, var(--surface))`;
  }
  if (colors.background) {
    variables["--bg"] = colors.background;
  }
  if (colors.card) {
    // Text colors follow the cards so everything stays readable on any card color.
    const light = isLight(colors.card);
    variables["--surface"] = colors.card;
    variables["--surface-muted"] = `color-mix(in srgb, ${colors.card} 92%, ${light ? "#000000" : "#ffffff"})`;
    variables["--text"] = light ? "#1a2233" : "#e8edf6";
    variables["--muted"] = light ? "#5b6578" : "#9ba7bc";
    variables["--border"] = `color-mix(in srgb, ${colors.card} 85%, ${light ? "#000000" : "#ffffff"})`;
  }
  // Patterns use the chosen pattern color, or else a soft shade of the text on top of them.
  const ink = (fallbackTextVariable: string, strength: number) =>
    colors.patternColor ? `color-mix(in srgb, ${colors.patternColor} 45%, transparent)` : `color-mix(in srgb, var(${fallbackTextVariable}) ${strength}%, transparent)`;
  // Page layers, top to bottom: pattern, then the faded photo, then the background color.
  const fade = `color-mix(in srgb, var(--bg) ${settings.photoFade}%, transparent)`;
  const pageLayers = [
    colors.pagePattern && patternLayers(colors.pagePattern, ink("--text", 9)),
    photo && `linear-gradient(${fade}, ${fade}), url("${photo}") center / cover no-repeat`,
  ].filter(Boolean);
  if (pageLayers.length > 0) {
    variables["--page-background"] = [...pageLayers, "var(--bg)"].join(", ");
  }
  const header = colors.headerPattern && patternLayers(colors.headerPattern, ink("--header-text", 14));
  if (header) {
    variables["--header-background"] = `${header}, var(--navy)`;
  }
  for (const [course, color] of Object.entries(settings.classes)) {
    const slot = courseClasses.get(course)?.replace("course-", "");
    if (slot) {
      variables[`--${slot}`] = color;
    }
  }
  return variables;
}

// Picking a preset or saved theme sets the light colors, and dark mode follows it: a dark theme
// (like Midnight) is used as is, and a light one gets the built-in dark colors with its accent and
// highlight. Either way it never leaves a light background in dark mode.
export function applyNamedTheme(settings: ThemeSettings, colors: ThemeColors, scope: ThemeTab | "all"): ThemeSettings {
  const darkVersion = colors.background && !isLight(colors.background) ? { ...colors } : undefined;
  if (scope === "all") {
    return { ...settings, all: { ...colors }, dark: { ...settings.dark, all: darkVersion ?? {} } };
  }
  const darkTabs = { ...settings.dark.tabs };
  if (darkVersion) darkTabs[scope] = darkVersion;
  else delete darkTabs[scope];
  return { ...settings, tabs: { ...settings.tabs, [scope]: { ...colors } }, dark: { ...settings.dark, tabs: darkTabs } };
}

export function themeNameProblem(name: string, settings: ThemeSettings): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return "Give your theme a name.";
  }
  if (trimmed.length > MAX_THEME_NAME_LENGTH) {
    return `Keep the name under ${MAX_THEME_NAME_LENGTH} characters.`;
  }
  const taken = [...PRESETS, ...settings.custom].some((theme) => theme.name.toLowerCase() === trimmed.toLowerCase());
  if (taken) {
    return "You already have a theme with that name.";
  }
  if (settings.custom.length >= MAX_CUSTOM_THEMES) {
    return `You can save up to ${MAX_CUSTOM_THEMES} themes. Delete one first.`;
  }
  return null;
}

export function addCustomTheme(settings: ThemeSettings, name: string, colors: NamedTheme["colors"]): ThemeSettings {
  return { ...settings, custom: [...settings.custom, { name: name.trim(), colors }] };
}

export function removeCustomTheme(settings: ThemeSettings, name: string): ThemeSettings {
  return { ...settings, custom: settings.custom.filter((theme) => theme.name !== name) };
}

// Repairs settings loaded from storage, keeping only valid colors and patterns.
export function sanitizeTheme(raw: unknown): ThemeSettings {
  const object = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
  const colors = (value: unknown): ThemeColors => {
    const source = object(value);
    const result: ThemeColors = {};
    for (const { key } of THEME_FIELDS) {
      if (isHexColor(source[key])) {
        result[key] = source[key];
      }
    }
    if (isPattern(source.pagePattern)) result.pagePattern = source.pagePattern;
    if (isPattern(source.headerPattern)) result.headerPattern = source.headerPattern;
    if (isHexColor(source.patternColor)) result.patternColor = source.patternColor;
    return result;
  };
  const source = object(raw);
  const tabsOf = (value: unknown): ThemeSettings["tabs"] => {
    const tabs: ThemeSettings["tabs"] = {};
    for (const tab of THEME_TABS) {
      const tabColors = colors(object(value)[tab]);
      if (Object.keys(tabColors).length > 0) {
        tabs[tab] = tabColors;
      }
    }
    return tabs;
  };
  const tabs = tabsOf(source.tabs);
  const dark = { all: colors(object(source.dark).all), tabs: tabsOf(object(source.dark).tabs) };
  const savedAppearance = object(source.appearance);
  const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const appearance: Appearance = {
    mode: ["light", "dark", "auto"].includes(savedAppearance.mode as string) ? (savedAppearance.mode as ColorMode) : DEFAULT_APPEARANCE.mode,
    autoBy: savedAppearance.autoBy === "time" ? "time" : "system",
    darkFrom: isTime(savedAppearance.darkFrom) ? savedAppearance.darkFrom : DEFAULT_APPEARANCE.darkFrom,
    darkTo: isTime(savedAppearance.darkTo) ? savedAppearance.darkTo : DEFAULT_APPEARANCE.darkTo,
  };
  const classes = Object.fromEntries(Object.entries(object(source.classes)).filter((entry): entry is [string, string] => isHexColor(entry[1])));
  const custom = (Array.isArray(source.custom) ? source.custom : [])
    .map((entry) => ({ name: object(entry).name, colors: colors(object(entry).colors) }))
    .filter((entry): entry is NamedTheme => typeof entry.name === "string" && entry.name.trim() !== "" && THEME_FIELDS.every(({ key }) => entry.colors[key]))
    .slice(0, MAX_CUSTOM_THEMES);
  const fade = Number(source.photoFade);
  const photoFade = Number.isFinite(fade) ? Math.min(MAX_PHOTO_FADE, Math.max(0, Math.round(fade))) : DEFAULT_PHOTO_FADE;
  return { all: colors(source.all), tabs, dark, appearance, classes, custom, photoFade };
}
