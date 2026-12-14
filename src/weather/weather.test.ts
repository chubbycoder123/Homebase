import { describe, expect, it } from "vitest";
import { forecastAnswer, URBANA_IL, URBANA_OH } from "../testing/fakeWeather";
import { contrastRatio, PRESETS } from "../theme/theme";
import type { Place } from "./weather";
import {
  activeMood,
  cleanForecast,
  cleanSavedForecast,
  describeWeather,
  formatDay,
  formatHour,
  formatTemperature,
  formatWind,
  forecastIsFor,
  forecastUrl,
  laterChance,
  placeLabel,
  placesFromSearch,
  sanitizeWeatherSettings,
  splitCityQuery,
  upcomingHours,
  WEATHER_MOODS,
  weatherSummary,
  weatherThemeVariables,
} from "./weather";

const urbana: Place = { name: "Urbana", region: "Illinois", country: "United States", latitude: 40.1106, longitude: -88.2073 };
const afternoon = new Date(2026, 10, 6, 14, 20);

describe("finding a city", () => {
  it("narrows “Urbana, IL” to Illinois using the state's abbreviation or name", () => {
    expect(splitCityQuery("  Urbana , IL ")).toEqual({ city: "Urbana", rest: "il" });
    for (const rest of ["il", "illinois", "ill"]) {
      expect(placesFromSearch({ results: [URBANA_OH, URBANA_IL] }, rest).map(placeLabel)).toEqual(["Urbana, Illinois"]);
    }
  });

  it("lists every match when nothing narrows it, and ignores a state that matches none", () => {
    expect(placesFromSearch({ results: [URBANA_IL, URBANA_OH] }, "")).toHaveLength(2);
    expect(placesFromSearch({ results: [URBANA_IL, URBANA_OH] }, "tx")).toHaveLength(2);
  });

  it("names places outside the US with their country", () => {
    const [paris] = placesFromSearch({ results: [{ name: "Paris", admin1: "Île-de-France", country: "France", country_code: "FR", latitude: 48.85, longitude: 2.35 }] }, "france");
    expect(placeLabel(paris)).toBe("Paris, Île-de-France, France");
  });

  it("handles no results and junk answers", () => {
    expect(placesFromSearch({}, "")).toEqual([]);
    expect(placesFromSearch(null, "il")).toEqual([]);
    expect(placesFromSearch({ results: [{ name: "Nowhere", latitude: 999, longitude: 0 }, "x", null] }, "")).toEqual([]);
  });
});

describe("reading the forecast", () => {
  it("reads Open-Meteo's answer and asks for the right place", () => {
    const forecast = cleanForecast(forecastAnswer({ temperature: 12, code: 61, now: afternoon }), urbana, 1000)!;
    expect(forecast.current).toMatchObject({ time: "2026-11-06T14:15", temperature: 12, code: 61, isDay: true });
    expect(forecast.hourly).toHaveLength(48);
    expect(forecast.daily).toHaveLength(7);
    expect(forecast.daily[0]).toMatchObject({ date: "2026-11-06", sunrise: "2026-11-06T06:42" });
    expect(forecastIsFor(forecast, urbana)).toBe(true);
    expect(forecastUrl(urbana)).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=40\.1106&longitude=-88\.2073&/);
  });

  it("refuses junk, and leaves out hours with missing numbers", () => {
    expect(cleanForecast(null, urbana, 0)).toBeNull();
    expect(cleanForecast({ current: {}, hourly: {}, daily: {} }, urbana, 0)).toBeNull();
    const answer = forecastAnswer({ now: afternoon });
    answer.hourly.temperature_2m[3] = Number.NaN;
    expect(cleanForecast(answer, urbana, 0)!.hourly).toHaveLength(47);
  });

  it("brings a saved forecast back exactly", () => {
    const raw = forecastAnswer({ now: afternoon });
    expect(cleanSavedForecast({ fetchedAt: 5, place: urbana, raw })).toEqual(cleanForecast(raw, urbana, 5));
    expect(cleanSavedForecast({ fetchedAt: "soon", place: urbana, raw })).toBeNull();
    expect(cleanSavedForecast("nonsense")).toBeNull();
  });

  it("starts the hours at the current one, and finds rain coming later today", () => {
    const forecast = cleanForecast(forecastAnswer({ laterRainChance: 70, now: afternoon }), urbana, 0)!;
    expect(upcomingHours(forecast, 12).map((hour) => hour.time.slice(11))).toEqual(["14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "00:00", "01:00"]);
    expect(laterChance(forecast)).toBe(70);
  });
});

describe("describing the weather", () => {
  it("names each kind of weather, with a night sky when it's clear after dark", () => {
    expect(describeWeather(0)).toEqual({ label: "Clear", icon: "☀️", mood: "clear-day" });
    expect(describeWeather(0, false)).toEqual({ label: "Clear", icon: "🌙", mood: "clear-night" });
    expect(describeWeather(63).mood).toBe("rain");
    expect(describeWeather(75)).toMatchObject({ label: "Heavy snow", mood: "snow" });
    expect(describeWeather(95).mood).toBe("storm");
    expect(describeWeather(45).mood).toBe("fog");
    expect(describeWeather(12345)).toMatchObject({ label: "Cloudy", mood: "cloudy" });
  });

  it("shows temperatures and wind in °F or °C, and times the way people say them", () => {
    expect(formatTemperature(0, "F")).toBe("32°");
    expect(formatTemperature(-40, "F")).toBe("-40°");
    expect(formatTemperature(21.6, "C")).toBe("22°");
    expect(formatWind(16, "F")).toBe("10 mph");
    expect(formatWind(16, "C")).toBe("16 km/h");
    expect(formatHour("2026-11-06T00:00")).toBe("12 AM");
    expect(formatHour("2026-11-06T12:00")).toBe("12 PM");
    expect(formatHour("2026-11-06T16:51")).toBe("4:51 PM");
    expect(formatDay("2026-11-06", "2026-11-06")).toBe("Today");
    expect(formatDay("2026-11-07", "2026-11-06")).toBe("Tomorrow");
    expect(formatDay("2026-11-09", "2026-11-06")).toBe("Monday");
    expect(formatDay("2027-01-01", "2026-12-31")).toBe("Tomorrow");
  });

  it("sums it up in one line for the Assignments tab", () => {
    const dry = cleanForecast(forecastAnswer({ temperature: 10, code: 3, now: afternoon }), urbana, 0)!;
    expect(weatherSummary(dry, "F")).toEqual({ icon: "☁️", mood: "cloudy", text: "50° Cloudy, feels like 46° · High 57° Low 41°" });
    const rainLater = cleanForecast(forecastAnswer({ temperature: 10, code: 2, laterRainChance: 60, now: afternoon }), urbana, 0)!;
    expect(weatherSummary(rainLater, "C").text).toBe("10° Partly cloudy, feels like 8° · High 14° Low 5° · 60% chance of rain later");
    // Already raining: no need to warn about rain later.
    const raining = cleanForecast(forecastAnswer({ code: 63, laterRainChance: 90, now: afternoon }), urbana, 0)!;
    expect(weatherSummary(raining, "F").text).not.toMatch(/later/);
  });
});

describe("weather colors", () => {
  it("keeps buttons visible against the cards, and header text readable, in light and dark mode", () => {
    for (const mood of WEATHER_MOODS) {
      for (const [dark, card] of [[false, "#ffffff"], [true, "#182133"], [false, "#fdf3ef"]] as const) {
        const variables = weatherThemeVariables(mood, dark, card);
        expect(contrastRatio(variables["--accent"], card), `${mood} button on ${card}`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(variables["--accent"], variables["--accent-text"]), `${mood} button text`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(variables["--navy"], variables["--header-text"]), `${mood} header`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("blends with each preset theme and still stays readable", () => {
    for (const preset of PRESETS) {
      const accents = new Set<string>();
      for (const mood of WEATHER_MOODS) {
        for (const [dark, card] of [[false, preset.colors.card], [true, "#182133"]] as const) {
          const variables = weatherThemeVariables(mood, dark, card, preset.colors);
          expect(contrastRatio(variables["--accent"], card), `${preset.name} ${mood} button`).toBeGreaterThanOrEqual(3);
          expect(contrastRatio(variables["--navy"], variables["--header-text"]), `${preset.name} ${mood} header`).toBeGreaterThanOrEqual(4.5);
          if (!dark) accents.add(variables["--accent"]);
        }
      }
      expect(accents.size, preset.name).toBe(WEATHER_MOODS.length);
    }
    const rainIn = (name: string) => weatherThemeVariables("rain", false, "#ffffff", PRESETS.find((preset) => preset.name === name)!.colors)["--accent"];
    expect(new Set(["Illinois", "Ocean", "Forest", "Sunset", "Lavender"].map(rainIn)).size).toBe(5);
  });

  it("gives each kind of weather its own look", () => {
    const accents = WEATHER_MOODS.map((mood) => weatherThemeVariables(mood, false, "#ffffff")["--accent"]);
    expect(new Set(accents).size).toBe(WEATHER_MOODS.length);
  });
});

describe("weather settings", () => {
  it("starts with no city, °F, the weather theme off, and animations following the computer, and repairs junk", () => {
    expect(sanitizeWeatherSettings(null)).toEqual({ place: null, unit: "F", themeMode: "off", motion: "system" });
    expect(sanitizeWeatherSettings({ place: { name: "", latitude: 1, longitude: 1 }, unit: "K", themeMode: "tornado", motion: "fast" })).toEqual({ place: null, unit: "F", themeMode: "off", motion: "system" });
    expect(sanitizeWeatherSettings({ place: urbana, unit: "C", themeMode: "snow", motion: "off" })).toEqual({ place: urbana, unit: "C", themeMode: "snow", motion: "off" });
    // Settings saved with the first on/off switch.
    expect(sanitizeWeatherSettings({ themeFromWeather: true }).themeMode).toBe("auto");
  });

  it("uses the chosen look, or the real weather's on Automatic", () => {
    const snowing = cleanForecast(forecastAnswer({ code: 73, now: afternoon }), urbana, 0)!;
    expect(activeMood("off", snowing)).toBeNull();
    expect(activeMood("auto", snowing)).toBe("snow");
    expect(activeMood("auto", null)).toBeNull();
    expect(activeMood("clear-day", snowing)).toBe("clear-day");
    expect(activeMood("storm", null)).toBe("storm");
  });
});
