// A stand-in for Open-Meteo in tests: answers city searches and forecasts the way the real service
// does, with whatever weather a test asks for.

import { vi } from "vitest";

export const URBANA_IL = { name: "Urbana", admin1: "Illinois", country: "United States", country_code: "US", latitude: 40.1106, longitude: -88.2073 };
export const URBANA_OH = { name: "Urbana", admin1: "Ohio", country: "United States", country_code: "US", latitude: 40.1084, longitude: -83.7524 };

const pad = (number: number) => String(number).padStart(2, "0");
const dateText = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeText = (date: Date) => `${dateText(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

export interface FakeConditions {
  temperature?: number; // °C now
  code?: number; // the weather code now
  isDay?: boolean;
  laterRainChance?: number; // the chance of rain in the hours later today
  now?: Date;
}

// An Open-Meteo forecast answer: 48 hours and 7 days from `now`.
export function forecastAnswer({ temperature = 10, code = 3, isDay = true, laterRainChance = 0, now = new Date() }: FakeConditions = {}) {
  const startOfHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());
  const hours = Array.from({ length: 48 }, (_, index) => new Date(startOfHour.getTime() + index * 3_600_000));
  const days = Array.from({ length: 7 }, (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + index));
  return {
    current: { time: timeText(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 15)), temperature_2m: temperature, apparent_temperature: temperature - 2, weather_code: code, is_day: isDay ? 1 : 0, wind_speed_10m: 16, relative_humidity_2m: 70 },
    hourly: {
      time: hours.map(timeText),
      temperature_2m: hours.map((_, index) => temperature + (index % 6)),
      precipitation_probability: hours.map((_, index) => (index === 0 ? 0 : laterRainChance)),
      weather_code: hours.map(() => code),
      is_day: hours.map((hour) => (hour.getHours() >= 7 && hour.getHours() < 18 ? 1 : 0)),
    },
    daily: {
      time: days.map(dateText),
      weather_code: days.map((_, index) => [code, 61, 0, 71, 2, 95, 45][index]),
      temperature_2m_max: days.map((_, index) => temperature + 4 + index),
      temperature_2m_min: days.map((_, index) => temperature - 5 + index),
      precipitation_probability_max: days.map((_, index) => index * 10),
      sunrise: days.map((day) => `${dateText(day)}T06:42`),
      sunset: days.map((day) => `${dateText(day)}T16:51`),
    },
  };
}

export interface FakeWeather {
  // Every Open-Meteo address asked for, in order.
  requests: string[];
  setConditions: (conditions: FakeConditions) => void;
}

// Answers Open-Meteo's addresses and passes everything else to the page's usual stand-in.
export function installFakeWeather({ places = [URBANA_IL, URBANA_OH], conditions = {}, offline = false }: { places?: object[]; conditions?: FakeConditions; offline?: boolean } = {}): FakeWeather {
  const fallback = globalThis.fetch;
  const requests: string[] = [];
  let current = conditions;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.includes("open-meteo.com")) return fallback(input, init);
      requests.push(url);
      if (offline) throw new TypeError("Failed to fetch");
      if (url.includes("geocoding-api")) {
        const name = new URL(url).searchParams.get("name")?.toLowerCase() ?? "";
        const results = places.filter((place) => (place as { name: string }).name.toLowerCase() === name);
        return new Response(JSON.stringify(results.length > 0 ? { results } : {}), { status: 200 });
      }
      return new Response(JSON.stringify(forecastAnswer(current)), { status: 200 });
    }),
  );
  return { requests, setConditions: (next) => (current = next) };
}
