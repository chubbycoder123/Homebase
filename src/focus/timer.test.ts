import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, formatClock, nextPhase, phaseLengthMs, sanitizeSettings } from "./timer";

describe("nextPhase", () => {
  const settings = { ...DEFAULT_SETTINGS, roundsBeforeLongBreak: 4 };

  it("takes a short break after each focus session until the long break is due", () => {
    expect(nextPhase("focus", 1, settings)).toBe("shortBreak");
    expect(nextPhase("focus", 3, settings)).toBe("shortBreak");
  });

  it("takes a long break after every 4th focus session", () => {
    expect(nextPhase("focus", 4, settings)).toBe("longBreak");
    expect(nextPhase("focus", 8, settings)).toBe("longBreak");
  });

  it("goes back to focus after any break", () => {
    expect(nextPhase("shortBreak", 1, settings)).toBe("focus");
    expect(nextPhase("longBreak", 4, settings)).toBe("focus");
  });
});

describe("custom lengths", () => {
  it("uses the lengths from the settings", () => {
    const settings = { ...DEFAULT_SETTINGS, focusMinutes: 50, shortBreakMinutes: 10 };
    expect(phaseLengthMs("focus", settings)).toBe(50 * 60 * 1000);
    expect(phaseLengthMs("shortBreak", settings)).toBe(10 * 60 * 1000);
  });

  it("repairs bad settings instead of breaking the timer", () => {
    const settings = sanitizeSettings({ focusMinutes: 0, shortBreakMinutes: "abc", longBreakMinutes: 999, roundsBeforeLongBreak: 2.6, sound: "yes" });
    expect(settings.focusMinutes).toBe(1);
    expect(settings.shortBreakMinutes).toBe(DEFAULT_SETTINGS.shortBreakMinutes);
    expect(settings.longBreakMinutes).toBe(90);
    expect(settings.roundsBeforeLongBreak).toBe(3);
    expect(settings.sound).toBe(DEFAULT_SETTINGS.sound);
  });
});

describe("formatClock", () => {
  it("shows minutes and seconds, rounding partial seconds up", () => {
    expect(formatClock(25 * 60 * 1000)).toBe("25:00");
    expect(formatClock(61_500)).toBe("01:02");
    expect(formatClock(-5)).toBe("00:00");
  });
});
