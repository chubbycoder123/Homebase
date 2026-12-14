import { describe, expect, it } from "vitest";
import type { Appearance } from "./theme";
import { addCustomTheme, applyNamedTheme, colorsForTab, contrastRatio, DEFAULT_APPEARANCE, EMPTY_THEME, isDarkNow, isLight, luminance, MIN_BUTTON_CONTRAST, parseHexColor, PRESETS, removeCustomTheme, sanitizeTheme, themeNameProblem, themeVariables } from "./theme";

const COURSE_CLASSES = new Map([
  ["CHEM 202", "course-c0"],
  ["MATH 231", "course-c1"],
]);

describe("themeVariables", () => {
  it("changes nothing when no theme is chosen", () => {
    expect(themeVariables(EMPTY_THEME, "email", COURSE_CLASSES)).toEqual({});
  });

  it("lets one tab override the colors chosen for all tabs", () => {
    const settings = { ...EMPTY_THEME, all: { header: "#13294b", accent: "#1d4f91" }, tabs: { focus: { header: "#1b4332" } } };
    expect(colorsForTab(settings, "focus")).toEqual({ header: "#1b4332", accent: "#1d4f91" });
    expect(colorsForTab(settings, "email")).toEqual({ header: "#13294b", accent: "#1d4f91" });
  });

  it("keeps text readable: dark text on light colors, light text on dark ones", () => {
    const light = themeVariables({ ...EMPTY_THEME, all: { header: "#ffe066", card: "#ffffff" } }, "assignments", COURSE_CLASSES);
    expect(light["--header-text"]).toBe("#13294b");
    expect(light["--text"]).toBe("#1a2233");
    const dark = themeVariables({ ...EMPTY_THEME, all: { header: "#0b1020", card: "#182133" } }, "assignments", COURSE_CLASSES);
    expect(dark["--header-text"]).toBe("#ffffff");
    expect(dark["--text"]).toBe("#e8edf6");
  });

  it("sets each class's chosen color in that class's color slot", () => {
    const variables = themeVariables({ ...EMPTY_THEME, classes: { "MATH 231": "#ff0000", "NOT A CLASS": "#00ff00" } }, "assignments", COURSE_CLASSES);
    expect(variables).toEqual({ "--c1": "#ff0000" });
  });
});

describe("isLight", () => {
  it("tells light colors from dark ones", () => {
    expect(isLight("#ffffff")).toBe(true);
    expect(isLight("#ff5f05")).toBe(false);
    expect(isLight("#13294b")).toBe(false);
  });
});

describe("sanitizeTheme", () => {
  it("keeps valid colors and drops anything else", () => {
    const theme = sanitizeTheme({
      all: { header: "#13294b", accent: "red", card: "#fff" },
      tabs: { focus: { highlight: "#ff5f05" }, nonsense: { header: "#000000" }, email: { header: 5 } },
      classes: { "MATH 231": "#123456", "CHEM 202": "url(evil)" },
    });
    expect(theme).toEqual({
      all: { header: "#13294b" },
      tabs: { focus: { highlight: "#ff5f05" } },
      // Themes saved before dark mode existed have no dark colors and follow the computer, as before.
      dark: { all: {}, tabs: {} },
      appearance: DEFAULT_APPEARANCE,
      classes: { "MATH 231": "#123456" },
      custom: [],
      photoFade: 35,
    });
    expect(sanitizeTheme(null)).toEqual(EMPTY_THEME);
  });
});

describe("custom themes", () => {
  const colors = { header: "#111111", highlight: "#222222", accent: "#333333", background: "#444444", card: "#555555" };

  it("saves, keeps, and deletes a named theme", () => {
    const saved = addCustomTheme(EMPTY_THEME, "  Night study ", colors);
    expect(saved.custom).toEqual([{ name: "Night study", colors }]);
    expect(sanitizeTheme(JSON.parse(JSON.stringify(saved))).custom).toEqual(saved.custom);
    expect(removeCustomTheme(saved, "Night study").custom).toEqual([]);
  });

  it("needs a new, non-empty, short name", () => {
    const saved = addCustomTheme(EMPTY_THEME, "Night study", colors);
    expect(themeNameProblem(" ", saved)).toBe("Give your theme a name.");
    expect(themeNameProblem("night STUDY", saved)).toContain("already");
    expect(themeNameProblem("ocean", saved)).toContain("already");
    expect(themeNameProblem("x".repeat(31), saved)).toContain("under 30");
    expect(themeNameProblem("Exam week", saved)).toBeNull();
  });

  it("drops saved themes that are missing colors", () => {
    expect(sanitizeTheme({ custom: [{ name: "Broken", colors: { header: "#111111" } }] }).custom).toEqual([]);
  });
});

describe("typed colors", () => {
  it("reads hex codes with or without # and in short form", () => {
    expect(parseHexColor("#FF5F05")).toBe("#ff5f05");
    expect(parseHexColor(" ff5f05 ")).toBe("#ff5f05");
    expect(parseHexColor("#f50")).toBe("#ff5500");
    expect(parseHexColor("orange-ish")).toBeNull();
    expect(parseHexColor("#12345")).toBeNull();
  });
});

describe("patterns", () => {
  it("draws a chosen pattern over the page and header colors", () => {
    const variables = themeVariables({ ...EMPTY_THEME, all: { pagePattern: "dots", headerPattern: "stripes" } }, "focus", new Map());
    expect(variables["--page-background"]).toMatch(/^radial-gradient\(.*var\(--bg\)$/);
    expect(variables["--header-background"]).toMatch(/^repeating-linear-gradient\(.*var\(--navy\)$/);
  });

  it("uses the chosen pattern color, and draws nothing for None", () => {
    const variables = themeVariables({ ...EMPTY_THEME, all: { pagePattern: "grid", headerPattern: "none", patternColor: "#ff0000" } }, "focus", new Map());
    expect(variables["--page-background"]).toContain("#ff0000");
    expect(variables["--header-background"]).toBeUndefined();
  });

  it("keeps valid patterns from storage and drops made-up ones", () => {
    expect(sanitizeTheme({ all: { pagePattern: "waves", headerPattern: "lasers", patternColor: "#123456" } }).all).toEqual({ pagePattern: "waves", patternColor: "#123456" });
  });
});

describe("background photo", () => {
  const PHOTO = "data:image/jpeg;base64,AAAA";

  it("puts the photo behind the page, faded by the chosen amount", () => {
    const variables = themeVariables({ ...EMPTY_THEME, photoFade: 50 }, "assignments", new Map(), PHOTO);
    expect(variables["--page-background"]).toBe(
      'linear-gradient(color-mix(in srgb, var(--bg) 50%, transparent), color-mix(in srgb, var(--bg) 50%, transparent)), url("data:image/jpeg;base64,AAAA") center / cover no-repeat, var(--bg)',
    );
  });

  it("draws a page pattern on top of the photo", () => {
    const variables = themeVariables({ ...EMPTY_THEME, all: { pagePattern: "dots" } }, "assignments", new Map(), PHOTO);
    const background = variables["--page-background"];
    expect(background.indexOf("radial-gradient")).toBeLessThan(background.indexOf("url("));
  });

  it("keeps the fade between 0 and 90 when loading", () => {
    expect(sanitizeTheme({ photoFade: 400 }).photoFade).toBe(90);
    expect(sanitizeTheme({ photoFade: -5 }).photoFade).toBe(0);
    expect(sanitizeTheme({}).photoFade).toBe(35);
  });
});

describe("dark mode", () => {
  const at = (hour: number, minute = 0) => new Date(2026, 9, 20, hour, minute);
  const byTime: Appearance = { mode: "auto", autoBy: "time", darkFrom: "19:00", darkTo: "07:00" };

  it("is dark between the two times, across midnight", () => {
    expect(isDarkNow(byTime, at(18, 59), false)).toBe(false);
    expect(isDarkNow(byTime, at(19, 0), false)).toBe(true);
    expect(isDarkNow(byTime, at(2, 30), false)).toBe(true);
    expect(isDarkNow(byTime, at(7, 0), false)).toBe(false);
    // A window inside one day works too.
    expect(isDarkNow({ ...byTime, darkFrom: "13:00", darkTo: "14:00" }, at(13, 30), false)).toBe(true);
  });

  it("follows the computer, or is always one mode", () => {
    expect(isDarkNow(DEFAULT_APPEARANCE, at(12), true)).toBe(true);
    expect(isDarkNow(DEFAULT_APPEARANCE, at(23), false)).toBe(false);
    expect(isDarkNow({ ...byTime, mode: "light" }, at(23), true)).toBe(false);
    expect(isDarkNow({ ...byTime, mode: "dark" }, at(12), false)).toBe(true);
  });

  it("uses a theme's dark colors when it has them, and otherwise keeps its highlight and a lighter accent", () => {
    const light = { header: "#13294b", highlight: "#ff5f05", accent: "#1d4f91", background: "#f3f5f9", card: "#ffffff", pagePattern: "dots" as const };
    const theme = { ...EMPTY_THEME, all: light };
    const fallback = colorsForTab(theme, "focus", true);
    expect(fallback.highlight).toBe("#ff5f05");
    expect(fallback.pagePattern).toBe("dots");
    expect(fallback.card).toBeUndefined();
    expect(fallback.header).toBeUndefined();
    // Dark blue would be hard to read on dark cards, so it's made lighter.
    expect(luminance(fallback.accent!)).toBeGreaterThan(luminance("#1d4f91") * 2);

    const withDark = { ...theme, dark: { all: { card: "#101010", accent: "#88aaff" }, tabs: {} } };
    expect(colorsForTab(withDark, "focus", true)).toEqual({ card: "#101010", accent: "#88aaff" });
  });

  it("looks exactly the same as before in light mode", () => {
    const saved = sanitizeTheme({ all: { header: "#0b3954", card: "#ffffff" }, tabs: { study: { accent: "#c2185b" } }, classes: { "CHEM 202": "#123456" } });
    const before = themeVariables({ ...saved, dark: { all: { card: "#000000" }, tabs: {} } }, "study", COURSE_CLASSES);
    expect(before).toEqual(themeVariables(saved, "study", COURSE_CLASSES));
    expect(before["--surface"]).toBe("#ffffff");
    expect(before["--c0"]).toBe("#123456");
  });
});

describe("buttons stay easy to see", () => {
  it("gives every preset readable button text and buttons that stand out, in light and dark mode", () => {
    for (const preset of PRESETS) {
      for (const dark of [false, true]) {
        const variables = themeVariables({ ...EMPTY_THEME, all: preset.colors }, "assignments", COURSE_CLASSES, null, dark);
        const card = variables["--surface"] ?? (dark ? "#182133" : "#ffffff");
        expect(contrastRatio(variables["--accent"], variables["--accent-text"]), `${preset.name} text, dark ${dark}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(variables["--accent"], card), `${preset.name} button, dark ${dark}`).toBeGreaterThanOrEqual(MIN_BUTTON_CONTRAST);
      }
    }
  });

  it("shifts a button color that blends into the cards, and leaves one that stands out alone", () => {
    const white = themeVariables({ ...EMPTY_THEME, all: { accent: "#ffffff", card: "#ffffff" } }, "focus", COURSE_CLASSES);
    expect(contrastRatio(white["--accent"], "#ffffff")).toBeGreaterThanOrEqual(MIN_BUTTON_CONTRAST);
    expect(contrastRatio(white["--accent"], white["--accent-text"])).toBeGreaterThanOrEqual(4.5);
    const darkOnDark = themeVariables({ ...EMPTY_THEME, all: { accent: "#1a1a1a", card: "#101010" } }, "focus", COURSE_CLASSES);
    expect(contrastRatio(darkOnDark["--accent"], "#101010")).toBeGreaterThanOrEqual(MIN_BUTTON_CONTRAST);
    expect(themeVariables({ ...EMPTY_THEME, all: { accent: "#1d4f91" } }, "focus", COURSE_CLASSES)["--accent"]).toBe("#1d4f91");
  });
});

describe("picking a theme keeps dark mode dark", () => {
  const ocean = PRESETS.find((preset) => preset.name === "Ocean")!;
  const midnight = PRESETS.find((preset) => preset.name === "Midnight")!;
  const darkBackground = (settings: typeof EMPTY_THEME) => themeVariables(settings, "assignments", new Map(), null, true)["--bg"];

  it("uses a light preset's own dark version in dark mode, not its light background", () => {
    // Ryan's case: the app was dark, so the editor was on the dark colors when he picked a preset.
    const picked = applyNamedTheme(EMPTY_THEME, ocean.colors, "all");
    expect(picked.all).toEqual(ocean.colors);
    expect(darkBackground(picked)).toBeUndefined();
    // Dark mode still gets the preset's accent and highlight.
    expect(colorsForTab(picked, "assignments", true).highlight).toBe(ocean.colors.highlight);
  });

  it("clears a light background saved earlier into the dark colors", () => {
    const broken = { ...EMPTY_THEME, dark: { all: { ...ocean.colors }, tabs: {} } };
    expect(isLight(darkBackground(broken)!)).toBe(true);
    expect(darkBackground(applyNamedTheme(broken, PRESETS[2].colors, "all"))).toBeUndefined();
  });

  it("keeps a dark theme's own colors in dark mode", () => {
    expect(darkBackground(applyNamedTheme(EMPTY_THEME, midnight.colors, "all"))).toBe(midnight.colors.background);
  });

  it("picks a theme for one tab without touching the others", () => {
    const picked = applyNamedTheme(EMPTY_THEME, ocean.colors, "study");
    expect(picked.tabs.study).toEqual(ocean.colors);
    expect(picked.all).toEqual({});
    expect(themeVariables(picked, "study", new Map(), null, true)["--bg"]).toBeUndefined();
  });
});
