// The 🌤️ Weather tab's data: finding a city, reading Open-Meteo's forecast (free, no key, and
// readable straight from the browser), describing the conditions, and the accent colors the
// weather gives the app when "Let the weather change the theme" is on.

import { luminance, mixHex, readableTextOn, standOutFrom } from "../theme/theme";

export interface Place {
  name: string;
  region: string; // the state or province, like "Illinois" ("" if none)
  country: string;
  latitude: number;
  longitude: number;
}

export type TemperatureUnit = "F" | "C";

// "off" keeps your own theme, "auto" follows the real weather, and a kind of weather always uses that look.
export type WeatherThemeMode = "off" | "auto" | WeatherMood;

// Whether weather looks and icons move: "system" follows the computer's "less motion" setting.
export type MotionSetting = "system" | "on" | "off";

export interface WeatherSettings {
  place: Place | null;
  unit: TemperatureUnit;
  themeMode: WeatherThemeMode;
  motion: MotionSetting;
}

export const DEFAULT_WEATHER_SETTINGS: WeatherSettings = { place: null, unit: "F", themeMode: "off", motion: "system" };

// Times are the city's own clock, written like "2026-11-06T15:00", so they can be compared as text.
export interface Forecast {
  fetchedAt: number;
  latitude: number;
  longitude: number;
  current: { time: string; temperature: number; feelsLike: number; code: number; isDay: boolean; wind: number; humidity: number };
  hourly: { time: string; temperature: number; rainChance: number; code: number; isDay: boolean }[];
  daily: { date: string; code: number; high: number; low: number; rainChance: number; sunrise: string; sunset: string }[];
}

export const MAX_CITY_LENGTH = 100;
// A forecast older than this is fetched again. The service updates its current temperature about
// every 15 minutes (2026-11-11: was 30, and Ryan saw the line stay the same too long).
export const FORECAST_MAX_AGE_MS = 15 * 60 * 1000;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function cleanPlace(value: unknown): Place | null {
  if (typeof value !== "object" || value === null) return null;
  const { name, region, country, latitude, longitude } = value as Record<string, unknown>;
  if (typeof name !== "string" || name.trim() === "" || !isNumber(latitude) || !isNumber(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { name: name.slice(0, MAX_CITY_LENGTH), region: typeof region === "string" ? region.slice(0, 60) : "", country: typeof country === "string" ? country.slice(0, 60) : "", latitude, longitude };
}

export function sanitizeWeatherSettings(value: unknown): WeatherSettings {
  const source = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  return {
    place: cleanPlace(source.place),
    unit: source.unit === "C" ? "C" : "F",
    themeMode: isThemeMode(source.themeMode) ? source.themeMode : source.themeFromWeather === true ? "auto" : "off",
    motion: source.motion === "on" || source.motion === "off" ? source.motion : "system",
  };
}

// "Urbana, Illinois", or with the country when it isn't the United States.
export function placeLabel(place: Place): string {
  const country = place.country === "United States" ? "" : place.country;
  return [place.name, place.region, country].filter(Boolean).join(", ");
}

const STATES: Record<string, string> = {
  al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut", de: "delaware", fl: "florida", ga: "georgia",
  hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky", la: "louisiana", me: "maine", md: "maryland",
  ma: "massachusetts", mi: "michigan", mn: "minnesota", ms: "mississippi", mo: "missouri", mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey",
  nm: "new mexico", ny: "new york", nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania", ri: "rhode island", sc: "south carolina",
  sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont", va: "virginia", wa: "washington", wv: "west virginia", wi: "wisconsin", wy: "wyoming", dc: "district of columbia",
};

// The city part and the rest of what was typed: "Urbana, IL" → "Urbana" and "il".
export function splitCityQuery(text: string): { city: string; rest: string } {
  const [city, ...rest] = text.split(",");
  return { city: city.trim(), rest: rest.join(",").trim().toLowerCase() };
}

export function geocodeUrl(city: string): string {
  return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json`;
}

// The places that match a city search, best first. Anything typed after a comma (a state, its
// abbreviation, or a country) narrows the list when something matches it.
export function placesFromSearch(raw: unknown, rest: string): Place[] {
  const results = typeof raw === "object" && raw !== null && Array.isArray((raw as { results?: unknown }).results) ? (raw as { results: unknown[] }).results : [];
  const places = results.flatMap((result) => {
    const source = (typeof result === "object" && result !== null ? result : {}) as Record<string, unknown>;
    const place = cleanPlace({ name: source.name, region: source.admin1, country: source.country, latitude: source.latitude, longitude: source.longitude });
    return place ? [{ place, code: typeof source.country_code === "string" ? source.country_code.toLowerCase() : "" }] : [];
  });
  if (rest === "") return places.map(({ place }) => place).slice(0, 5);
  const wanted = STATES[rest] ?? rest;
  const matches = places.filter(({ place, code }) => {
    const region = place.region.toLowerCase();
    const country = place.country.toLowerCase();
    return region.startsWith(wanted) || country.startsWith(wanted) || code === rest || (["us", "usa"].includes(rest) && code === "us");
  });
  return (matches.length > 0 ? matches : places).map(({ place }) => place).slice(0, 5);
}

// Asks in Celsius and km/h; the app converts for showing, so switching °F and °C needs no new request.
export function forecastUrl(place: Place): string {
  const parameters = new URLSearchParams({
    latitude: place.latitude.toFixed(4),
    longitude: place.longitude.toFixed(4),
    current: "temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m",
    hourly: "temperature_2m,precipitation_probability,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    timezone: "auto",
    forecast_days: "7",
  });
  return `https://api.open-meteo.com/v1/forecast?${parameters}`;
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Reads Open-Meteo's answer, or null if it isn't one. Hours or days with missing numbers are left out.
export function cleanForecast(raw: unknown, place: Place, now: number): Forecast | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { current, hourly, daily } = raw as Record<string, Record<string, unknown> | undefined>;
  if (!current || !hourly || !daily) return null;
  const column = (source: Record<string, unknown>, name: string): unknown[] => (Array.isArray(source[name]) ? (source[name] as unknown[]) : []);
  if (typeof current.time !== "string" || !TIME.test(current.time) || !isNumber(current.temperature_2m) || !isNumber(current.weather_code)) return null;

  const hourTimes = column(hourly, "time");
  const hours = hourTimes.flatMap((time, index) => {
    const temperature = column(hourly, "temperature_2m")[index];
    const code = column(hourly, "weather_code")[index];
    const rainChance = column(hourly, "precipitation_probability")[index];
    if (typeof time !== "string" || !TIME.test(time) || !isNumber(temperature) || !isNumber(code)) return [];
    return [{ time, temperature, code, rainChance: isNumber(rainChance) ? rainChance : 0, isDay: column(hourly, "is_day")[index] !== 0 }];
  });
  const days = column(daily, "time").flatMap((date, index) => {
    const value = (name: string) => column(daily, name)[index];
    const [code, high, low, rainChance, sunrise, sunset] = ["weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "sunrise", "sunset"].map(value);
    if (typeof date !== "string" || !DATE.test(date) || !isNumber(code) || !isNumber(high) || !isNumber(low)) return [];
    const time = (text: unknown) => (typeof text === "string" && TIME.test(text) ? text : "");
    return [{ date, code, high, low, rainChance: isNumber(rainChance) ? rainChance : 0, sunrise: time(sunrise), sunset: time(sunset) }];
  });
  if (days.length === 0) return null;
  return {
    fetchedAt: now,
    latitude: place.latitude,
    longitude: place.longitude,
    current: {
      time: current.time,
      temperature: current.temperature_2m,
      feelsLike: isNumber(current.apparent_temperature) ? current.apparent_temperature : current.temperature_2m,
      code: current.weather_code,
      isDay: current.is_day !== 0,
      wind: isNumber(current.wind_speed_10m) ? current.wind_speed_10m : 0,
      humidity: isNumber(current.relative_humidity_2m) ? current.relative_humidity_2m : 0,
    },
    hourly: hours,
    daily: days,
  };
}

// The last forecast is saved as Open-Meteo sent it, so it shows right away next time and is
// checked the same way as one just fetched.
export interface SavedForecast {
  fetchedAt: number;
  place: Place;
  raw: unknown;
}

export function cleanSavedForecast(value: unknown): Forecast | null {
  if (typeof value !== "object" || value === null) return null;
  const { fetchedAt, place, raw } = value as Record<string, unknown>;
  const cleanedPlace = cleanPlace(place);
  return isNumber(fetchedAt) && cleanedPlace ? cleanForecast(raw, cleanedPlace, fetchedAt) : null;
}

export function forecastIsFor(forecast: Forecast, place: Place): boolean {
  return Math.abs(forecast.latitude - place.latitude) < 0.001 && Math.abs(forecast.longitude - place.longitude) < 0.001;
}

// The kinds of weather that look different in the app.
export type WeatherMood = "clear-day" | "clear-night" | "partly" | "cloudy" | "fog" | "rain" | "storm" | "snow";

const CONDITIONS: { codes: number[]; label: string; icon: string; nightIcon?: string; mood: WeatherMood }[] = [
  { codes: [0], label: "Clear", icon: "☀️", nightIcon: "🌙", mood: "clear-day" },
  { codes: [1], label: "Mostly clear", icon: "🌤️", nightIcon: "🌙", mood: "clear-day" },
  { codes: [2], label: "Partly cloudy", icon: "⛅", nightIcon: "☁️", mood: "partly" },
  { codes: [3], label: "Cloudy", icon: "☁️", mood: "cloudy" },
  { codes: [45, 48], label: "Fog", icon: "🌫️", mood: "fog" },
  { codes: [51, 53, 55], label: "Drizzle", icon: "🌦️", mood: "rain" },
  { codes: [56, 57], label: "Freezing drizzle", icon: "🌧️", mood: "rain" },
  { codes: [61], label: "Light rain", icon: "🌧️", mood: "rain" },
  { codes: [63], label: "Rain", icon: "🌧️", mood: "rain" },
  { codes: [65], label: "Heavy rain", icon: "🌧️", mood: "rain" },
  { codes: [66, 67], label: "Freezing rain", icon: "🌧️", mood: "rain" },
  { codes: [71], label: "Light snow", icon: "🌨️", mood: "snow" },
  { codes: [73], label: "Snow", icon: "🌨️", mood: "snow" },
  { codes: [75], label: "Heavy snow", icon: "❄️", mood: "snow" },
  { codes: [77], label: "Snow grains", icon: "🌨️", mood: "snow" },
  { codes: [80, 81], label: "Rain showers", icon: "🌦️", mood: "rain" },
  { codes: [82], label: "Heavy showers", icon: "🌧️", mood: "rain" },
  { codes: [85, 86], label: "Snow showers", icon: "🌨️", mood: "snow" },
  { codes: [95], label: "Thunderstorm", icon: "⛈️", mood: "storm" },
  { codes: [96, 99], label: "Thunderstorm with hail", icon: "⛈️", mood: "storm" },
];

// What a weather code means, in words and an icon. Clear weather after dark is a night sky.
export function describeWeather(code: number, isDay = true): { label: string; icon: string; mood: WeatherMood } {
  // An unknown code counts as cloudy.
  const condition = CONDITIONS.find((each) => each.codes.includes(code)) ?? CONDITIONS[3];
  const nightIcon = isDay ? undefined : condition.nightIcon;
  return { label: condition.label, icon: nightIcon ?? condition.icon, mood: nightIcon && condition.mood === "clear-day" ? "clear-night" : condition.mood };
}

export function formatTemperature(celsius: number, unit: TemperatureUnit): string {
  return `${Math.round(unit === "F" ? (celsius * 9) / 5 + 32 : celsius)}°`;
}

export function formatWind(kmh: number, unit: TemperatureUnit): string {
  return unit === "F" ? `${Math.round(kmh / 1.609)} mph` : `${Math.round(kmh)} km/h`;
}

// "3 PM" from "2026-11-06T15:00".
export function formatHour(time: string): string {
  const hour = Number(time.slice(11, 13));
  const minute = time.slice(14, 16);
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}${minute === "00" ? "" : `:${minute}`} ${hour < 12 ? "AM" : "PM"}`;
}

// "Today", "Tomorrow", or the weekday, for a day in the forecast.
export function formatDay(date: string, today: string): string {
  if (date === today) return "Today";
  const [year, month, day] = date.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);
  const daysAway = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(todayYear, todayMonth - 1, todayDay)) / 86_400_000);
  if (daysAway === 1) return "Tomorrow";
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

// The coming hours, starting with the one happening now.
export function upcomingHours(forecast: Forecast, count: number): Forecast["hourly"] {
  const thisHour = `${forecast.current.time.slice(0, 13)}:00`;
  return forecast.hourly.filter((hour) => hour.time >= thisHour).slice(0, count);
}

export function today(forecast: Forecast): Forecast["daily"][number] | undefined {
  return forecast.daily.find((day) => day.date === forecast.current.time.slice(0, 10)) ?? forecast.daily[0];
}

// The highest chance of rain (or snow) for the rest of today, after this hour.
export function laterChance(forecast: Forecast): number {
  const date = forecast.current.time.slice(0, 10);
  const later = upcomingHours(forecast, 24).filter((hour) => hour.time.startsWith(date)).slice(1);
  return later.reduce((best, hour) => Math.max(best, hour.rainChance), 0);
}

// The one line on the Assignments tab: "☁️ 48° Cloudy, feels like 44° · High 52° Low 40° · 70% chance of rain later".
export function weatherSummary(forecast: Forecast, unit: TemperatureUnit): { icon: string; mood: WeatherMood; text: string } {
  const { icon, label, mood } = describeWeather(forecast.current.code, forecast.current.isDay);
  const day = today(forecast);
  const parts = [`${formatTemperature(forecast.current.temperature, unit)} ${label}, feels like ${formatTemperature(forecast.current.feelsLike, unit)}`];
  if (day) parts.push(`High ${formatTemperature(day.high, unit)} Low ${formatTemperature(day.low, unit)}`);
  const chance = laterChance(forecast);
  if (chance >= 30 && mood !== "rain" && mood !== "storm" && mood !== "snow") parts.push(`${chance}% chance of ${day && day.high <= 0 ? "snow" : "rain"} later`);
  return { icon, mood, text: parts.join(" · ") };
}

// The colors each kind of weather gives the header, highlights, and buttons.
const MOOD_COLORS: Record<WeatherMood, { header: string; highlight: string; accent: string }> = {
  "clear-day": { header: "#8a3b12", highlight: "#f59e0b", accent: "#b45309" },
  "clear-night": { header: "#1e1b4b", highlight: "#fde68a", accent: "#4f46e5" },
  partly: { header: "#2f4f6f", highlight: "#f2c14e", accent: "#2f6f9f" },
  cloudy: { header: "#3f4a5a", highlight: "#94a3b8", accent: "#52617a" },
  fog: { header: "#4f5866", highlight: "#cbd5e1", accent: "#5f6b7d" },
  rain: { header: "#1e3a5f", highlight: "#60a5fa", accent: "#2563eb" },
  storm: { header: "#2e1065", highlight: "#facc15", accent: "#6d28d9" },
  snow: { header: "#1e4e79", highlight: "#bae6fd", accent: "#0284c7" },
};

export const WEATHER_MOODS = Object.keys(MOOD_COLORS) as WeatherMood[];

// The names in the Weather theme menu.
export const MOOD_NAMES: Record<WeatherMood, string> = {
  "clear-day": "Sunny",
  "clear-night": "Clear night",
  partly: "Partly cloudy",
  cloudy: "Cloudy",
  fog: "Fog",
  rain: "Rain",
  storm: "Thunderstorm",
  snow: "Snow",
};

function isThemeMode(value: unknown): value is WeatherThemeMode {
  return value === "off" || value === "auto" || WEATHER_MOODS.includes(value as WeatherMood);
}

// The look to use right now: the chosen one, the real weather's (once there's a forecast), or none.
export function activeMood(mode: WeatherThemeMode, forecast: Forecast | null): WeatherMood | null {
  if (mode === "off") return null;
  if (mode !== "auto") return mode;
  return forecast ? describeWeather(forecast.current.code, forecast.current.isDay).mood : null;
}

// The theme's own colors that the weather blends with (the built-in ones when none are chosen).
export interface BaseColors {
  header?: string;
  highlight?: string;
  accent?: string;
}

const BUILT_IN_LIGHT = { header: "#13294b", highlight: "#ff5f05", accent: "#1d4f91" };
const BUILT_IN_DARK = { header: "#0c1a33", highlight: "#ff5f05", accent: "#7fa6ef" };
// How much of the main theme shows through the weather's colors, so each theme gets its own
// version of each weather look.
const THEME_SHARE = 0.35;

// The theme variables the weather sets, on top of the chosen theme. Buttons still stand out from
// the cards (light or dark), and header text stays readable.
export function weatherThemeVariables(mood: WeatherMood, dark: boolean, card: string, base: BaseColors = {}): Record<string, string> {
  const own = { ...(dark ? BUILT_IN_DARK : BUILT_IN_LIGHT), ...base };
  const colors = {
    header: mixHex(MOOD_COLORS[mood].header, own.header, THEME_SHARE),
    highlight: mixHex(MOOD_COLORS[mood].highlight, own.highlight, THEME_SHARE),
    accent: mixHex(MOOD_COLORS[mood].accent, own.accent, THEME_SHARE),
  };
  const header = dark ? mixHex(colors.header, "#0b1020", 0.45) : colors.header;
  const lightened = dark && luminance(colors.accent) < 0.25 ? mixHex(colors.accent, "#ffffff", 0.45) : colors.accent;
  const accent = standOutFrom(lightened, card);
  return {
    "--navy": header,
    "--header-text": readableTextOn(header),
    "--orange": colors.highlight,
    "--accent": accent,
    "--accent-text": readableTextOn(accent),
    "--accent-soft": `color-mix(in srgb, ${accent} 15%, var(--surface))`,
  };
}
