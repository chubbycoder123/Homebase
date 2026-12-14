import { describe, expect, it } from "vitest";
import { DEFAULT_BLOCKING, normalizeSite, sanitizeBlocking, siteProblem } from "./blocking";

describe("normalizeSite", () => {
  it("turns pasted links and capitals into a bare domain", () => {
    expect(normalizeSite("https://www.youtube.com/watch?v=abc")).toBe("youtube.com");
    expect(normalizeSite("  Instagram.com ")).toBe("instagram.com");
    expect(normalizeSite("m.reddit.com/r/uiuc")).toBe("m.reddit.com");
  });

  it("rejects things that aren't websites", () => {
    expect(normalizeSite("youtube")).toBeNull();
    expect(normalizeSite("not a site.com")).toBeNull();
    expect(normalizeSite("")).toBeNull();
  });
});

describe("siteProblem", () => {
  it("explains what's wrong with a site before it's added", () => {
    expect(siteProblem("youtube", [])).toContain("doesn't look like a website");
    expect(siteProblem("www.youtube.com", ["youtube.com"])).toContain("already on your list");
    expect(siteProblem("app.localhost", [])).toContain("block this app");
    expect(siteProblem("workers.dev", [])).toContain("block this app");
    expect(siteProblem("coursework-dashboard.coursework.workers.dev", [])).toContain("block this app");
    expect(siteProblem("other.workers.dev", [])).toBeNull();
    expect(siteProblem("tiktok.com", ["youtube.com"])).toBeNull();
  });
});

describe("sanitizeBlocking", () => {
  it("starts with YouTube blocked", () => {
    expect(sanitizeBlocking(null)).toEqual(DEFAULT_BLOCKING);
    expect(DEFAULT_BLOCKING.sites).toContain("youtube.com");
  });

  it("cleans up saved sites and drops bad ones", () => {
    expect(sanitizeBlocking({ enabled: false, sites: ["https://www.TikTok.com/", "tiktok.com", "nonsense", 5] })).toEqual({ enabled: false, sites: ["tiktok.com"], updatedAt: 0 });
  });
});
