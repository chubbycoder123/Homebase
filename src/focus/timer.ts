// The focus timer's rules, kept separate from the screen so they can be tested.

export type Phase = "focus" | "shortBreak" | "longBreak";

export interface TimerSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  roundsBeforeLongBreak: number;
  autoStartNext: boolean;
  sound: boolean;
  notifications: boolean;
}

export const DEFAULT_SETTINGS: TimerSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  roundsBeforeLongBreak: 4,
  autoStartNext: false,
  sound: true,
  notifications: true,
};

export const SETTING_LIMITS = {
  focusMinutes: { min: 1, max: 180 },
  shortBreakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 90 },
  roundsBeforeLongBreak: { min: 1, max: 12 },
} as const;

export const PHASE_LABELS: Record<Phase, string> = {
  focus: "Focus",
  shortBreak: "Short break",
  longBreak: "Long break",
};

function clampWhole(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
}

// Repairs settings that came from storage or a form, so a bad value can't break the timer.
export function sanitizeSettings(raw: Partial<Record<keyof TimerSettings, unknown>>): TimerSettings {
  const numberSetting = (key: keyof typeof SETTING_LIMITS) =>
    clampWhole(raw[key], SETTING_LIMITS[key].min, SETTING_LIMITS[key].max, DEFAULT_SETTINGS[key]);
  const booleanSetting = (key: "autoStartNext" | "sound" | "notifications") => (typeof raw[key] === "boolean" ? raw[key] : DEFAULT_SETTINGS[key]);
  return {
    focusMinutes: numberSetting("focusMinutes"),
    shortBreakMinutes: numberSetting("shortBreakMinutes"),
    longBreakMinutes: numberSetting("longBreakMinutes"),
    roundsBeforeLongBreak: numberSetting("roundsBeforeLongBreak"),
    autoStartNext: booleanSetting("autoStartNext"),
    sound: booleanSetting("sound"),
    notifications: booleanSetting("notifications"),
  };
}

export function phaseLengthMs(phase: Phase, settings: TimerSettings): number {
  const minutes = { focus: settings.focusMinutes, shortBreak: settings.shortBreakMinutes, longBreak: settings.longBreakMinutes }[phase];
  return minutes * 60 * 1000;
}

// completedFocusSessions counts the focus session that just ended.
export function nextPhase(phase: Phase, completedFocusSessions: number, settings: TimerSettings): Phase {
  if (phase !== "focus") {
    return "focus";
  }
  return completedFocusSessions % settings.roundsBeforeLongBreak === 0 ? "longBreak" : "shortBreak";
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
