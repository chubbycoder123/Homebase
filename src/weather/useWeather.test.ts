// @vitest-environment jsdom
// The weather keeps itself up to date while the app is open, even after one request gets stuck
// (2026-11-11: Ryan saw the front-page weather line stay the same until he pressed Refresh).

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forecastAnswer } from "../testing/fakeWeather";
import { useWeather, WEATHER_REQUEST_LIMIT_MS } from "./useWeather";
import type { Place } from "./weather";
import { FORECAST_MAX_AGE_MS } from "./weather";

const URBANA: Place = { name: "Urbana", region: "Illinois", country: "United States", latitude: 40.1106, longitude: -88.2073 };

const NOW = new Date(2026, 10, 11, 9, 0);
let answers: ("stuck" | number)[];
let requests: number;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(NOW);
  requests = 0;
  answers = [];
  // Each request takes the next answer: a temperature, or "stuck" (never answers until given up).
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      requests += 1;
      const answer = answers.shift() ?? 10;
      if (answer === "stuck") {
        return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
      }
      return Promise.resolve(new Response(JSON.stringify(forecastAnswer({ temperature: answer, now: new Date() }))));
    }),
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const passTime = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const temperatureOf = (state: ReturnType<typeof useWeather>["state"]) => (state.kind === "ready" ? state.forecast.current.temperature : null);

it("gets a new forecast every 15 minutes on its own", async () => {
  answers = [10, 12];
  const { result } = renderHook(() => useWeather(URBANA));
  await passTime(0);
  expect(temperatureOf(result.current.state)).toBe(10);
  await passTime(FORECAST_MAX_AGE_MS + 60_000);
  expect(temperatureOf(result.current.state)).toBe(12);
  expect(requests).toBe(2);
});

it("gives up on a stuck request, and the next automatic check still updates the weather", async () => {
  answers = [10, "stuck", 14];
  const { result } = renderHook(() => useWeather(URBANA));
  await passTime(0);
  // The refresh after 15 minutes gets stuck…
  await passTime(FORECAST_MAX_AGE_MS + 1_000);
  expect(requests).toBe(2);
  expect(result.current.state).toMatchObject({ kind: "ready", refreshing: true });
  // …and is given up, keeping the last forecast on screen.
  await passTime(WEATHER_REQUEST_LIMIT_MS);
  expect(result.current.state).toMatchObject({ kind: "ready", refreshing: false });
  expect(temperatureOf(result.current.state)).toBe(10);
  expect(requests).toBe(2);
  // A minute later the automatic check tries again, without anyone pressing Refresh.
  await passTime(60_000);
  expect(temperatureOf(result.current.state)).toBe(14);
});
