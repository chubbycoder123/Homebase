import { describe, expect, it } from "vitest";
import { activeSnoozes, isSnoozed, sanitizeSnoozes, startOfPickedDay, tomorrow } from "./snooze";

const now = new Date(2026, 9, 16, 22, 30); // Fri Oct 16, 10:30 PM

describe("snooze", () => {
  it("hides an assignment until the start of the next day, then brings it back", () => {
    const snoozes = { a: tomorrow(now) };
    expect(snoozes.a).toBe(new Date(2026, 9, 17).getTime());
    expect(isSnoozed(snoozes, "a", now)).toBe(true);
    expect(isSnoozed(snoozes, "a", new Date(2026, 9, 17, 0, 0, 1))).toBe(false);
    expect(isSnoozed(snoozes, "other", now)).toBe(false);
  });

  it("forgets snoozes that have ended", () => {
    expect(activeSnoozes({ old: now.getTime() - 1, current: now.getTime() + 1 }, now)).toEqual({ current: now.getTime() + 1 });
  });

  it("accepts a picked day from tomorrow up to 30 days out", () => {
    expect(startOfPickedDay("2026-10-20", now)).toBe(new Date(2026, 9, 20).getTime());
    expect(startOfPickedDay("2026-10-16", now)).toBeNull();
    expect(startOfPickedDay("2026-12-31", now)).toBeNull();
    expect(startOfPickedDay("nope", now)).toBeNull();
  });

  it("drops broken saved snoozes", () => {
    expect(sanitizeSnoozes({ a: 5, b: "5", c: null })).toEqual({ a: 5 });
    expect(sanitizeSnoozes([1])).toEqual({});
  });
});
