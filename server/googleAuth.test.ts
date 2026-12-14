import { describe, expect, it } from "vitest";
import { exchangeCode, readCookie, REFRESH_COOKIE, refreshAccess, refreshCookieHeader } from "./googleAuth";

describe("refresh cookie", () => {
  it("is HttpOnly so page scripts can't read the saved sign-in", () => {
    const header = refreshCookieHeader("token/with=symbols");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Strict");
    expect(readCookie(header.split(";")[0], REFRESH_COOKIE)).toBe("token/with=symbols");
  });

  it("is cleared on sign-out", () => {
    expect(refreshCookieHeader(null)).toContain("Max-Age=0");
  });

  it("is found among other cookies", () => {
    expect(readCookie(`a=1; ${REFRESH_COOKIE}=abc; b=2`, REFRESH_COOKIE)).toBe("abc");
    expect(readCookie(undefined, REFRESH_COOKIE)).toBeUndefined();
  });
});

describe("without a client secret", () => {
  it("explains what to add instead of failing mysteriously", async () => {
    const result = await exchangeCode("some-code", { clientId: "id", clientSecret: "" }, "https://example.com/api/google/callback");
    expect(result.status).toBe(500);
    expect(JSON.stringify(result.body)).toContain("GOOGLE_CLIENT_SECRET");
  });
});

describe("refreshAccess", () => {
  it("reports 'not signed in' when there is no saved sign-in", async () => {
    expect((await refreshAccess(undefined, { clientId: "id", clientSecret: "secret" })).status).toBe(401);
  });
});
