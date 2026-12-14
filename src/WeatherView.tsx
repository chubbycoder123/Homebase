import type { FormEvent, ReactNode } from "react";
import { Fragment, useRef, useState } from "react";
import type { SectionOrder } from "./layout/tabs";
import type { WeatherState } from "./weather/useWeather";
import WeatherIcon from "./WeatherIcon";
import type { Forecast, MotionSetting, Place, TemperatureUnit, WeatherSettings, WeatherThemeMode } from "./weather/weather";
import {
  describeWeather,
  formatDay,
  formatHour,
  formatTemperature,
  formatWind,
  geocodeUrl,
  MAX_CITY_LENGTH,
  MOOD_NAMES,
  placeLabel,
  placesFromSearch,
  splitCityQuery,
  today,
  upcomingHours,
  WEATHER_MOODS,
} from "./weather/weather";

interface WeatherViewProps {
  settings: WeatherSettings;
  onSettingsChange: (next: WeatherSettings) => void;
  state: WeatherState;
  onRefresh: () => void;
  sectionOrder: SectionOrder["weather"];
  // The weather line on the Assignments tab (the same switch as in 🧹 Simplify).
  shownOnAssignments: boolean;
  onShownOnAssignmentsChange: (shown: boolean) => void;
}

type SearchState = { kind: "idle" } | { kind: "searching" } | { kind: "results"; places: Place[] } | { kind: "error"; message: string };

function fetchedTime(forecast: Forecast): string {
  return new Date(forecast.fetchedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export default function WeatherView({ settings, onSettingsChange, state, onRefresh, sectionOrder, shownOnAssignments, onShownOnAssignmentsChange }: WeatherViewProps) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ kind: "idle" });
  const [notice, setNotice] = useState<string | null>(null);
  // Only the newest search may show its results.
  const latestSearch = useRef(0);
  const unit = settings.unit;
  const computerWantsLessMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function update(change: Partial<WeatherSettings>) {
    onSettingsChange({ ...settings, ...change });
  }

  function choose(place: Place) {
    update({ place });
    setSearch({ kind: "idle" });
    setQuery("");
    setNotice(`Showing the weather for ${placeLabel(place)}.`);
  }

  async function findCity(event: FormEvent) {
    event.preventDefault();
    const { city, rest } = splitCityQuery(query);
    if (city === "") {
      setSearch({ kind: "error", message: "Type a city name, like “Urbana, IL”." });
      return;
    }
    if (query.length > MAX_CITY_LENGTH) {
      setSearch({ kind: "error", message: `Keep it under ${MAX_CITY_LENGTH} characters.` });
      return;
    }
    const request = ++latestSearch.current;
    setSearch({ kind: "searching" });
    setNotice(null);
    let places: Place[] | null = null;
    try {
      const response = await fetch(geocodeUrl(city));
      if (response.ok) places = placesFromSearch(await response.json(), rest);
    } catch {
      // Handled below.
    }
    if (request !== latestSearch.current) return;
    if (places === null) {
      setSearch({ kind: "error", message: "Couldn't search for cities. Check your internet connection and try again." });
    } else if (places.length === 0) {
      setSearch({ kind: "error", message: `Couldn't find “${city}”. Check the spelling, or try a nearby bigger city.` });
    } else if (places.length === 1) {
      choose(places[0]);
    } else {
      setSearch({ kind: "results", places });
    }
  }

  const forecast = state.kind === "ready" ? state.forecast : null;

  const settingsSection = (
    <section className="section weather-settings" aria-labelledby="weather-settings-title">
      <h2 id="weather-settings-title">Weather settings</h2>
      <form className="setup weather-city" onSubmit={findCity} noValidate>
        <label htmlFor="weather-city">{settings.place ? `City (now ${placeLabel(settings.place)})` : "Your city"}</label>
        <div className="weather-city-row">
          <input
            id="weather-city"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Urbana, IL"
            autoComplete="address-level2"
            maxLength={MAX_CITY_LENGTH + 20}
            aria-invalid={search.kind === "error"}
            aria-describedby="weather-city-help"
          />
          <button type="submit" disabled={search.kind === "searching"}>
            {search.kind === "searching" ? "Searching…" : settings.place ? "Change city" : "Find city"}
          </button>
        </div>
        <p id="weather-city-help" className="help">
          Only the city name is sent, to Open-Meteo (a free weather service), to look it up.
        </p>
      </form>
      {search.kind === "error" && (
        <p className="field-error" role="alert">
          {search.message}
        </p>
      )}
      {search.kind === "results" && (
        <div className="weather-results">
          <p className="help">Which one?</p>
          <ul>
            {search.places.map((place) => (
              <li key={`${place.latitude},${place.longitude}`}>
                <button type="button" className="secondary small" onClick={() => choose(place)}>
                  {placeLabel(place)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {notice && (
        <p className="help" role="status">
          {notice}
        </p>
      )}
      <fieldset className="weather-unit">
        <legend>Temperatures in</legend>
        {(["F", "C"] as TemperatureUnit[]).map((option) => (
          <label key={option} className="checkbox">
            <input type="radio" name="weather-unit" checked={unit === option} onChange={() => update({ unit: option })} />
            °{option} ({option === "F" ? "Fahrenheit" : "Celsius"})
          </label>
        ))}
      </fieldset>
      <div className="setup weather-theme">
        <label htmlFor="weather-theme">Weather theme</label>
        <select id="weather-theme" value={settings.themeMode} onChange={(event) => update({ themeMode: event.target.value as WeatherThemeMode })} aria-describedby="weather-theme-help">
          <option value="off">Off (your own theme)</option>
          <option value="auto">Automatic (follow the real weather)</option>
          <optgroup label="Always look like">
            {WEATHER_MOODS.map((mood) => (
              <option key={mood} value={mood}>
                {MOOD_NAMES[mood]}
              </option>
            ))}
          </optgroup>
        </select>
        <p id="weather-theme-help" className="help">
          {settings.themeMode === "auto" && !settings.place
            ? "Automatic starts once you pick a city above."
            : "Buttons, highlights, and the header take on the weather's colors, blended with your own theme, with light rain, snow, or sunshine in the background. Off brings your own theme back."}
        </p>
      </div>
      <div className="setup weather-theme">
        <label htmlFor="weather-motion">Animations</label>
        <select id="weather-motion" value={settings.motion} onChange={(event) => update({ motion: event.target.value as MotionSetting })} aria-describedby="weather-motion-help">
          <option value="system">Follow my computer</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
        <p id="weather-motion-help" className="help">
          {settings.motion === "system" && computerWantsLessMotion
            ? "Your computer asks apps for less motion (Windows: Settings → Accessibility → Visual effects → Animation effects), so the weather holds still. Choose On to animate it anyway."
            : "Moving rain, snow, clouds, and icons, and colors that fade when the weather look changes."}
        </p>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={shownOnAssignments} onChange={(event) => onShownOnAssignmentsChange(event.target.checked)} />
        Show the weather on the Assignments tab
      </label>
    </section>
  );

  if (!settings.place || state.kind === "no-place") {
    return (
      <div className="weather">
        <h2 className="view-title">Weather</h2>
        <p className="help">Pick your city to see today's weather, the next 12 hours, and the week ahead.</p>
        {settingsSection}
      </div>
    );
  }

  const status =
    state.kind === "loading" ? (
      <p className="help" role="status">
        Getting the weather for {placeLabel(settings.place)}…
      </p>
    ) : state.kind === "error" ? (
      <div className="error" role="alert">
        <p>{state.error}</p>
        <button type="button" className="secondary small" onClick={onRefresh}>
          Try again
        </button>
      </div>
    ) : null;

  const day = forecast ? today(forecast) : undefined;
  const now = forecast ? describeWeather(forecast.current.code, forecast.current.isDay) : null;

  const sections: Record<SectionOrder["weather"][number], ReactNode> = {
    now:
      forecast && now ? (
        <section className="section weather-now" aria-labelledby="weather-now-title">
          <h2 id="weather-now-title" className="visually-hidden">
            Right now
          </h2>
          <div className="weather-now-main">
            <WeatherIcon icon={now.icon} mood={now.mood} className="weather-now-icon" />
            <div>
              <p className="weather-now-temperature">{formatTemperature(forecast.current.temperature, unit)}</p>
              <p className="weather-now-label">{now.label}</p>
            </div>
          </div>
          <dl className="weather-details">
            <div>
              <dt>Feels like</dt>
              <dd>{formatTemperature(forecast.current.feelsLike, unit)}</dd>
            </div>
            {day && (
              <div>
                <dt>High / low</dt>
                <dd>
                  {formatTemperature(day.high, unit)} / {formatTemperature(day.low, unit)}
                </dd>
              </div>
            )}
            {day && (
              <div>
                <dt>Rain or snow</dt>
                <dd>{day.rainChance}% chance today</dd>
              </div>
            )}
            <div>
              <dt>Wind</dt>
              <dd>{formatWind(forecast.current.wind, unit)}</dd>
            </div>
            <div>
              <dt>Humidity</dt>
              <dd>{forecast.current.humidity}%</dd>
            </div>
            {day?.sunrise && day.sunset && (
              <div>
                <dt>Sunrise / sunset</dt>
                <dd>
                  {formatHour(day.sunrise)} / {formatHour(day.sunset)}
                </dd>
              </div>
            )}
          </dl>
        </section>
      ) : null,
    hours: forecast ? (
      <section className="section" aria-labelledby="weather-hours-title">
        <h2 id="weather-hours-title">Next 12 hours</h2>
        <ol className="weather-hours">
          {upcomingHours(forecast, 12).map((hour, index) => {
            const looks = describeWeather(hour.code, hour.isDay);
            return (
              <li key={hour.time} className="weather-hour">
                <span className="weather-hour-time">{index === 0 ? "Now" : formatHour(hour.time)}</span>
                <WeatherIcon icon={looks.icon} mood={looks.mood} label={looks.label} className="weather-hour-icon" />
                <span className="weather-hour-temperature">{formatTemperature(hour.temperature, unit)}</span>
                <span className="weather-chance" title="Chance of rain or snow">
                  {hour.rainChance > 0 ? `💧${hour.rainChance}%` : ""}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    ) : null,
    days: forecast ? (
      <section className="section" aria-labelledby="weather-days-title">
        <h2 id="weather-days-title">Next 7 days</h2>
        <ul className="weather-days">
          {forecast.daily.map((each) => {
            const looks = describeWeather(each.code);
            return (
              <li key={each.date} className="weather-day">
                <span className="weather-day-name">{formatDay(each.date, forecast.current.time.slice(0, 10))}</span>
                <WeatherIcon icon={looks.icon} mood={looks.mood} className="weather-day-icon" />
                <span className="weather-day-label">{looks.label}</span>
                <span className="weather-chance">{each.rainChance > 0 ? `💧${each.rainChance}%` : ""}</span>
                <span className="weather-day-temperatures">
                  <strong>{formatTemperature(each.high, unit)}</strong> / {formatTemperature(each.low, unit)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null,
    settings: settingsSection,
  };

  return (
    <div className="weather">
      <div className="header">
        <h2 className="view-title">Weather in {placeLabel(settings.place)}</h2>
        {state.kind === "ready" && (
          <div className="header-actions">
            <span className="help">{state.refreshing ? "Updating…" : `Updated ${fetchedTime(state.forecast)}`}</span>
            <button type="button" className="secondary small" onClick={onRefresh} disabled={state.refreshing}>
              Refresh
            </button>
          </div>
        )}
      </div>
      {status}
      {state.kind === "ready" && state.error && (
        <p className="field-error" role="alert">
          {state.error} Showing the forecast from {fetchedTime(state.forecast)}.
        </p>
      )}
      {sectionOrder.map((section) => (
        <Fragment key={section}>{sections[section]}</Fragment>
      ))}
    </div>
  );
}
