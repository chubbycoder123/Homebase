import type { WeatherMood } from "./weather/weather";

// Light rain, snow, stars, drifting clouds, or a sun glow behind the page, for "Let the weather
// change the theme". It sits behind everything, can't be clicked, and holds still for people who
// ask their computer for less motion (see styles.css).
export default function WeatherEffects({ mood }: { mood: WeatherMood }) {
  return (
    <div className={`weather-effects weather-${mood}`} aria-hidden="true">
      {mood === "storm" && <div className="weather-flash" />}
    </div>
  );
}
