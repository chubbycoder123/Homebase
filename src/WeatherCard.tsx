import type { WeatherState } from "./weather/useWeather";
import type { TemperatureUnit, WeatherMood } from "./weather/weather";
import { weatherSummary } from "./weather/weather";
import WeatherIcon from "./WeatherIcon";

interface WeatherCardProps {
  state: WeatherState;
  unit: TemperatureUnit;
  // Opens the 🌤️ Weather tab, or null when that tab is hidden in ⚙️ Layout.
  onOpen: (() => void) | null;
}

// One line of weather at the top of the Assignments tab.
export default function WeatherCard({ state, unit, onOpen }: WeatherCardProps) {
  let icon = "🌤️";
  let mood: WeatherMood = "partly";
  let text: string;
  if (state.kind === "no-place") {
    text = "Add your city to see the weather here";
  } else if (state.kind === "loading") {
    text = "Checking the weather…";
  } else if (state.kind === "error") {
    text = "Couldn't get the weather right now";
  } else {
    ({ icon, mood, text } = weatherSummary(state.forecast, unit));
  }
  const content = (
    <>
      <WeatherIcon icon={icon} mood={mood} className="weather-card-icon" />
      <span>{text}</span>
    </>
  );
  if (!onOpen) {
    return (
      <p className="weather-card" aria-label={`Weather: ${text}`}>
        {content}
      </p>
    );
  }
  return (
    <button type="button" className="weather-card" onClick={onOpen} aria-label={`Weather: ${text}. Open the Weather tab`}>
      {content}
    </button>
  );
}
