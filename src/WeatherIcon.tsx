import type { WeatherMood } from "./weather/weather";

// A weather emoji that moves a little in its own way (the sun turns, clouds drift, rain bobs,
// storms flicker), unless animations are off (see Animations in Weather settings).
export default function WeatherIcon({ icon, mood, label, className = "" }: { icon: string; mood: WeatherMood; label?: string; className?: string }) {
  return label ? (
    <span className={`weather-icon weather-icon-${mood} ${className}`} role="img" aria-label={label}>
      {icon}
    </span>
  ) : (
    <span className={`weather-icon weather-icon-${mood} ${className}`} aria-hidden="true">
      {icon}
    </span>
  );
}
