// @vitest-environment jsdom
// The 🌤️ Weather tab, its line on the Assignments tab, and the Weather theme,
// used the way Ryan described: type the city, check the forecast, pick a look, and turn it off.

import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { loadWeatherSettings, saveTheme, saveWeatherSettings } from "./storage";
import { installFakeWeather } from "./testing/fakeWeather";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";
import { EMPTY_THEME, PRESETS } from "./theme/theme";


const urbana = { name: "Urbana", region: "Illinois", country: "United States", latitude: 40.1106, longitude: -88.2073 };
let errors: ReturnType<typeof collectConsoleErrors>;

beforeEach(() => {
  setUpTestPage();
  errors = collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("style");
});

async function openApp() {
  await act(async () => {
    render(<App />);
  });
}

const click = (element: Element) => act(async () => fireEvent.click(element));

async function openWeatherTab() {
  await click(screen.getByRole("tab", { name: /Weather/ }));
  return screen.getAllByRole("tabpanel", { hidden: true }).find((panel) => !panel.hidden)!;
}

async function findCity(panel: HTMLElement, text: string) {
  await act(async () => fireEvent.change(within(panel).getByLabelText(/Your city|City \(now/), { target: { value: text } }));
  await click(within(panel).getByRole("button", { name: /Find city|Change city/ }));
}

const cssVariable = (name: string) => document.documentElement.style.getPropertyValue(name);

describe("setting up the weather", () => {
  it("asks a new user for their city, on the Weather tab and the Assignments tab", async () => {
    installFakeWeather();
    await openApp();
    const card = screen.getByRole("button", { name: /Weather: Add your city/ });
    await click(card);
    expect(screen.getByText(/Pick your city to see today's weather/)).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });

  it("finds “Urbana, IL”, shows now, the next 12 hours, and 7 days, and puts a summary on Assignments", async () => {
    const weather = installFakeWeather({ conditions: { temperature: 10, code: 3 } });
    await openApp();
    const panel = await openWeatherTab();
    await findCity(panel, "Urbana, IL");

    expect(await within(panel).findByRole("heading", { name: "Weather in Urbana, Illinois" })).toBeTruthy();
    expect(within(panel).getByText("50°", { selector: ".weather-now-temperature" })).toBeTruthy();
    expect(within(panel).getByText("Cloudy", { selector: ".weather-now-label" })).toBeTruthy();
    expect(within(panel).getAllByRole("listitem").filter((item) => item.classList.contains("weather-hour"))).toHaveLength(12);
    expect(within(panel).getByText("Now")).toBeTruthy();
    expect(within(panel).getAllByText(/Today|Tomorrow|day$/).length).toBeGreaterThanOrEqual(7);
    expect(within(panel).getByText(/Sunrise/)).toBeTruthy();
    expect(weather.requests.filter((url) => url.includes("geocoding"))[0]).toContain("name=Urbana&");
    expect(loadWeatherSettings().place).toMatchObject({ name: "Urbana", region: "Illinois" });

    await click(screen.getByRole("tab", { name: /Assignments/ }));
    expect(screen.getByRole("button", { name: /Weather: 50° Cloudy, feels like 46° · High 57° Low 41°/ })).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });

  it("asks which one when a city name matches several places", async () => {
    installFakeWeather();
    await openApp();
    const panel = await openWeatherTab();
    await findCity(panel, "Urbana");
    expect(await within(panel).findByText("Which one?")).toBeTruthy();
    await click(within(panel).getByRole("button", { name: "Urbana, Ohio" }));
    expect(await within(panel).findByRole("heading", { name: "Weather in Urbana, Ohio" })).toBeTruthy();
  });

  it("explains a city it can't find, an empty box, and being offline", async () => {
    installFakeWeather();
    await openApp();
    const panel = await openWeatherTab();
    await findCity(panel, "   ");
    expect(within(panel).getByRole("alert").textContent).toMatch(/Type a city name/);
    await findCity(panel, "Atlantis");
    expect((await within(panel).findByRole("alert")).textContent).toMatch(/Couldn't find “Atlantis”/);
    cleanup();

    installFakeWeather({ offline: true });
    await openApp();
    const offlinePanel = await openWeatherTab();
    await findCity(offlinePanel, "Urbana, IL");
    expect((await within(offlinePanel).findByRole("alert")).textContent).toMatch(/Couldn't search for cities/);
  });

  it("says when the forecast can't be fetched, and Try again gets it", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    const fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetch);
    await openApp();
    expect(await screen.findByRole("button", { name: /Couldn't get the weather right now/ })).toBeTruthy();
    const panel = await openWeatherTab();
    expect(within(panel).getByRole("alert").textContent).toMatch(/Check your internet connection/);
    installFakeWeather();
    await click(within(panel).getByRole("button", { name: "Try again" }));
    expect(await within(panel).findByText("Cloudy", { selector: ".weather-now-label" })).toBeTruthy();
  });
});

describe("weather settings", () => {
  it("switches to °C right away, without asking the weather service again", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    const weather = installFakeWeather({ conditions: { temperature: 10 } });
    await openApp();
    const panel = await openWeatherTab();
    await within(panel).findByText("50°", { selector: ".weather-now-temperature" });
    const asked = weather.requests.length;
    await click(within(panel).getByRole("radio", { name: /Celsius/ }));
    expect(within(panel).getByText("10°", { selector: ".weather-now-temperature" })).toBeTruthy();
    expect(weather.requests).toHaveLength(asked);
  });

  it("shows the saved forecast right away after a reload, without fetching it again", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    const weather = installFakeWeather();
    await openApp();
    await screen.findByRole("button", { name: /Weather: 50°/ });
    cleanup();
    weather.requests.length = 0;
    await openApp();
    expect(screen.getByRole("button", { name: /Weather: 50°/ })).toBeTruthy();
    expect(weather.requests).toEqual([]);
  });

  it("hides the line on the Assignments tab when asked", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    installFakeWeather();
    await openApp();
    const panel = await openWeatherTab();
    await click(within(panel).getByRole("checkbox", { name: "Show the weather on the Assignments tab" }));
    await click(screen.getByRole("tab", { name: /Assignments/ }));
    expect(screen.queryByRole("button", { name: /^Weather:/ })).toBeNull();
  });

  it("shows the line without a link when the Weather tab is hidden in Layout", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    localStorage.setItem("tabLayout", JSON.stringify({ hidden: ["weather"] }));
    installFakeWeather();
    await openApp();
    expect(await screen.findByLabelText(/Weather: 50°/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Weather:/ })).toBeNull();
  });
});

describe("the weather theme", () => {
  const chooseLook = async (look: string) => {
    const menu = screen.getByLabelText("Weather theme");
    await act(async () => fireEvent.change(menu, { target: { value: look } }));
  };

  it("follows the real weather on Automatic: rain gives blue accents and falling rain, and Off puts the theme back", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    installFakeWeather({ conditions: { code: 63 } });
    await openApp();
    expect(cssVariable("--accent")).toBe("");
    const panel = await openWeatherTab();
    await within(panel).findByText(/Updated/);
    await chooseLook("auto");
    expect(cssVariable("--accent")).not.toBe("");
    expect(document.querySelector(".weather-effects.weather-rain")?.getAttribute("aria-hidden")).toBe("true");
    expect(loadWeatherSettings().themeMode).toBe("auto");

    await chooseLook("off");
    expect(cssVariable("--accent")).toBe("");
    expect(document.querySelector(".weather-effects")).toBeNull();
  });

  it("keeps a chosen look whatever the weather, even before a city is picked", async () => {
    installFakeWeather({ conditions: { code: 0 } });
    await openApp();
    await openWeatherTab();
    await chooseLook("snow");
    expect(document.querySelector(".weather-effects.weather-snow")).not.toBeNull();
    expect(document.querySelector(".weather-flash")).toBeNull();
    const snowAccent = cssVariable("--accent");
    await chooseLook("storm");
    expect(document.querySelector(".weather-effects.weather-storm")).not.toBeNull();
    expect(document.querySelector(".weather-storm .weather-flash")).not.toBeNull();
    expect(cssVariable("--accent")).not.toBe(snowAccent);
    cleanup();
    await openApp();
    expect(document.querySelector(".weather-effects.weather-storm")).not.toBeNull();
  });

  it("blends with the main theme, so the same weather looks different in each theme", async () => {
    installFakeWeather();
    saveWeatherSettings({ place: null, unit: "F", themeMode: "rain", motion: "system" });
    const accents: string[] = [];
    for (const name of ["Ocean", "Forest", "Sunset"]) {
      const preset = PRESETS.find((each) => each.name === name)!;
      saveTheme({ ...EMPTY_THEME, all: preset.colors });
      await openApp();
      accents.push(cssVariable("--accent"));
      cleanup();
    }
    expect(new Set(accents).size).toBe(3);
  });

  it("brings back a chosen theme's own colors, unchanged, when it's turned off", async () => {
    const ocean = PRESETS.find((preset) => preset.name === "Ocean")!;
    saveTheme({ ...EMPTY_THEME, all: ocean.colors });
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "off", motion: "system" });
    installFakeWeather({ conditions: { code: 75 } });
    await openApp();
    const before = { accent: cssVariable("--accent"), header: cssVariable("--navy"), background: cssVariable("--bg") };
    const panel = await openWeatherTab();
    await within(panel).findByText(/Updated/);
    await chooseLook("auto");
    expect(cssVariable("--accent")).not.toBe(before.accent);
    expect(cssVariable("--bg")).toBe(before.background);
    expect(document.querySelector(".weather-effects.weather-snow")).not.toBeNull();
    await chooseLook("off");
    expect({ accent: cssVariable("--accent"), header: cssVariable("--navy"), background: cssVariable("--bg") }).toEqual(before);
  });

  it("shows stars on a clear night, and keeps Automatic on after a reload", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "auto", motion: "system" });
    installFakeWeather({ conditions: { code: 0, isDay: false } });
    await openApp();
    await screen.findByRole("button", { name: /Weather: .*Clear/ });
    expect(document.querySelector(".weather-effects.weather-clear-night")).not.toBeNull();
    expect(document.documentElement.dataset.mode).toBe("light");
  });

  it("waits for a forecast on Automatic, and says it needs a city", async () => {
    saveWeatherSettings({ place: null, unit: "F", themeMode: "auto", motion: "system" });
    installFakeWeather();
    await openApp();
    expect(cssVariable("--accent")).toBe("");
    expect(document.querySelector(".weather-effects")).toBeNull();
    await openWeatherTab();
    expect(screen.getByText(/Automatic starts once you pick a city/)).toBeTruthy();
  });

  it("turns on the old “Let the weather change the theme” switch as Automatic", () => {
    localStorage.setItem("weatherSettings", JSON.stringify({ place: urbana, unit: "F", themeFromWeather: true, showOnAssignments: true }));
    expect(loadWeatherSettings().themeMode).toBe("auto");
  });
});

describe("animations", () => {
  const motionMenu = () => screen.getByLabelText("Animations");

  it("moves the icons and the weather look, and Off stops them all", async () => {
    saveWeatherSettings({ place: urbana, unit: "F", themeMode: "auto", motion: "system" });
    installFakeWeather({ conditions: { code: 63 } });
    await openApp();
    const card = await screen.findByRole("button", { name: /Weather: .*Rain/ });
    expect(card.querySelector(".weather-icon.weather-icon-rain")).not.toBeNull();
    expect(document.documentElement.dataset.weather).toBe("rain");
    expect(document.documentElement.dataset.motion).toBe("system");
    const panel = await openWeatherTab();
    expect(panel.querySelectorAll(".weather-hour .weather-icon-rain").length).toBe(12);

    await act(async () => fireEvent.change(motionMenu(), { target: { value: "off" } }));
    expect(document.documentElement.dataset.motion).toBe("off");
    expect(loadWeatherSettings().motion).toBe("off");
    await act(async () => fireEvent.change(screen.getByLabelText("Weather theme"), { target: { value: "off" } }));
    expect(document.documentElement.dataset.weather).toBeUndefined();
  });

  it("says when the computer is asking for less motion, and how to animate anyway", async () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    installFakeWeather();
    await openApp();
    await openWeatherTab();
    expect(screen.getByText(/Your computer asks apps for less motion/)).toBeTruthy();
    await act(async () => fireEvent.change(motionMenu(), { target: { value: "on" } }));
    expect(screen.queryByText(/Your computer asks apps for less motion/)).toBeNull();
    expect(document.documentElement.dataset.motion).toBe("on");
  });

  it("stops weather motion in the stylesheet when Off, or when the computer asks unless it's On", () => {
    const css = readFileSync("src/styles.css", "utf8").replace(/\s+/g, " ");
    expect(css).toContain(':root[data-motion="off"] .weather-effects::before');
    expect(css).toContain(':root[data-motion="off"] .weather-icon { animation: none; }');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ :root:not\(\[data-motion="on"\]\) \.weather-effects/);
    expect(css).toContain(':root[data-motion="off"] .weather-flash');
  });

  it("keeps the moving weather cheap to draw, so the app doesn't lag", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const weatherRules = css.slice(css.indexOf(".weather-effects {"), css.indexOf("/* Weather icons"));
    // A filter on a full-screen moving layer repaints the whole screen every frame.
    expect(weatherRules).not.toMatch(/\bfilter:/);
    // Lightning fades its own layer instead of recoloring the page.
    expect(weatherRules).not.toMatch(/@keyframes weather-lightning \{[^@]*background/);
  });
});
