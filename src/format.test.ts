import { describe, expect, it } from "vitest";
import { timeAgo } from "./format";

describe("timeAgo", () => {
  const now = new Date(2026, 9, 12, 18, 0);

  it("uses short times for recent emails", () => {
    expect(timeAgo(new Date(2026, 9, 12, 17, 59, 30), now)).toBe("just now");
    expect(timeAgo(new Date(2026, 9, 12, 17, 35), now)).toBe("25m ago");
    expect(timeAgo(new Date(2026, 9, 12, 9, 0), now)).toBe("9h ago");
  });

  it("says Yesterday, then falls back to the date", () => {
    expect(timeAgo(new Date(2026, 9, 11, 20, 0), now)).toBe("Yesterday");
    expect(timeAgo(new Date(2026, 9, 5, 12, 0), now)).toMatch(/Oct/);
  });
});
