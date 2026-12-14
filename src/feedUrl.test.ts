import { describe, expect, it } from "vitest";
import { isCanvasFeedUrl } from "./feedUrl";

describe("isCanvasFeedUrl", () => {
  it("accepts a Canvas calendar feed link", () => {
    expect(isCanvasFeedUrl("https://canvas.illinois.edu/feeds/calendars/user_abc123XYZ.ics")).toBe(true);
  });

  it("refuses anything the server shouldn't fetch", () => {
    expect(isCanvasFeedUrl("")).toBe(false);
    expect(isCanvasFeedUrl("not a link")).toBe(false);
    expect(isCanvasFeedUrl("http://canvas.illinois.edu/feeds/calendars/user_abc.ics")).toBe(false);
    expect(isCanvasFeedUrl("https://evil.example.com/feeds/calendars/user_abc.ics")).toBe(false);
    expect(isCanvasFeedUrl("https://canvas.illinois.edu.evil.com/feeds/calendars/user_abc.ics")).toBe(false);
    expect(isCanvasFeedUrl("https://canvas.illinois.edu/api/v1/users/self")).toBe(false);
  });
});
