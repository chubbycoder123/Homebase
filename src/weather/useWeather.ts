import { useCallback, useEffect, useRef, useState } from "react";
import { loadWeatherForecast, saveWeatherForecast } from "../storage";
import type { Forecast, Place } from "./weather";
import { cleanForecast, FORECAST_MAX_AGE_MS, forecastIsFor, forecastUrl } from "./weather";

export type WeatherState =
  | { kind: "no-place" }
  | { kind: "loading" }
  | { kind: "ready"; forecast: Forecast; refreshing: boolean; error?: string }
  | { kind: "error"; error: string };

// How often to look whether the forecast is old (cheap: it only compares times).
const CHECK_EVERY_MS = 60 * 1000;
// A request that hasn't answered by then is given up, so one stuck request (say, from a laptop going
// to sleep mid-request) can't stop the automatic updates for good (2026-11-11).
export const WEATHER_REQUEST_LIMIT_MS = 15 * 1000;

// The forecast for the chosen city: the saved one right away, then a fresh one whenever it's over
// 15 minutes old (checked every minute while the page is showing, and when it's shown again).
export function useWeather(place: Place | null): { state: WeatherState; refresh: () => void } {
  const [state, setState] = useState<WeatherState>(() => {
    if (!place) return { kind: "no-place" };
    const saved = loadWeatherForecast();
    return saved && forecastIsFor(saved, place) ? { kind: "ready", forecast: saved, refreshing: false } : { kind: "loading" };
  });
  // Only the newest request may change what's shown, so a slow answer for an old city is ignored.
  const latestRequest = useRef(0);
  const latestState = useRef(state);
  latestState.current = state;
  // Whether a request is out, and when the forecast on screen was fetched, kept here as they change
  // rather than read from the last drawn screen, so the automatic check never sees old values.
  const requestOut = useRef(false);
  const fetchedAt = useRef(state.kind === "ready" ? state.forecast.fetchedAt : 0);

  const fetchForecast = useCallback(async (wanted: Place) => {
    const request = ++latestRequest.current;
    requestOut.current = true;
    setState((previous) => (previous.kind === "ready" && forecastIsFor(previous.forecast, wanted) ? { ...previous, refreshing: true, error: undefined } : { kind: "loading" }));
    let forecast: Forecast | null = null;
    let raw: unknown = null;
    const giveUp = new AbortController();
    const timer = window.setTimeout(() => giveUp.abort(), WEATHER_REQUEST_LIMIT_MS);
    try {
      const response = await fetch(forecastUrl(wanted), { signal: giveUp.signal });
      if (response.ok) {
        raw = await response.json();
        forecast = cleanForecast(raw, wanted, Date.now());
      }
    } catch {
      // Offline, the service is down, or it took too long; handled below.
    } finally {
      window.clearTimeout(timer);
    }
    if (request !== latestRequest.current) return;
    requestOut.current = false;
    if (forecast) {
      fetchedAt.current = forecast.fetchedAt;
      saveWeatherForecast({ fetchedAt: forecast.fetchedAt, place: wanted, raw });
      setState({ kind: "ready", forecast, refreshing: false });
      return;
    }
    const error = "Couldn't get the weather. Check your internet connection, then try Refresh.";
    setState((previous) => (previous.kind === "ready" ? { ...previous, refreshing: false, error } : { kind: "error", error }));
  }, []);

  // A new city: show its saved forecast if there is one, and fetch if it's old.
  useEffect(() => {
    if (!place) {
      latestRequest.current++;
      setState({ kind: "no-place" });
      return;
    }
    const current = latestState.current;
    const shown = current.kind === "ready" && forecastIsFor(current.forecast, place) ? current.forecast : null;
    const saved = shown ?? loadWeatherForecast();
    if (saved && forecastIsFor(saved, place)) {
      if (!shown) setState({ kind: "ready", forecast: saved, refreshing: false });
      fetchedAt.current = saved.fetchedAt;
      if (Date.now() - saved.fetchedAt < FORECAST_MAX_AGE_MS) return;
    }
    void fetchForecast(place);
  }, [place, fetchForecast]);

  // Keeps it fresh while the app is open.
  useEffect(() => {
    if (!place) return;
    function refreshIfOld() {
      if (document.hidden) return;
      if (!requestOut.current && Date.now() - fetchedAt.current >= FORECAST_MAX_AGE_MS) void fetchForecast(place!);
    }
    const timer = window.setInterval(refreshIfOld, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", refreshIfOld);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfOld);
    };
  }, [place, fetchForecast]);

  const refresh = useCallback(() => {
    if (place) void fetchForecast(place);
  }, [place, fetchForecast]);

  return { state, refresh };
}
