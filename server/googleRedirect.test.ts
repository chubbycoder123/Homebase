// @vitest-environment node
// Signing in to Gmail in the same tab (googleRedirect.ts): Google's page and back, without a pop-up.

import { afterEach, describe, expect, it, vi } from "vitest";
import { REFRESH_COOKIE } from "./googleAuth";
import { handleGoogleRedirect, STATE_COOKIE } from "./googleRedirect";

const KEYS = { clientId: "client-id", clientSecret: "client-secret" };
const ORIGIN = "https://coursework-dashboard.coursework.workers.dev";

afterEach(() => vi.unstubAllGlobals());

const start = (from: string) => handleGoogleRedirect({ path: "/api/google/start", query: new URLSearchParams({ from }), origin: ORIGIN, cookieHeader: undefined }, KEYS);

function callback(query: Record<string, string>, cookieHeader?: string) {
  return handleGoogleRedirect({ path: "/api/google/callback", query: new URLSearchParams(query), origin: ORIGIN, cookieHeader }, KEYS);
}

// The cookie the start step set, as the browser would send it back.
function cookieFrom(setCookie: string): string {
  return setCookie.split(";")[0];
}

describe("signing in to Gmail in the same tab", () => {
  it("asks Google for a lasting sign-in and comes back to the tab it started from, signed in", async () => {
    const tokenRequests: URLSearchParams[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        tokenRequests.push(new URLSearchParams(String(init.body)));
        return Response.json({ access_token: "access", expires_in: 3600, refresh_token: "refresh-1" });
      }),
    );
    const started = (await start("email"))!;
    const google = new URL(started.location);
    expect(google.searchParams.get("access_type")).toBe("offline");
    expect(google.searchParams.get("scope")).toContain("gmail.readonly");
    expect(started.cookies[0]).toMatch(/HttpOnly; Secure; SameSite=Lax/);

    const back = (await callback({ code: "one-time-code", state: google.searchParams.get("state")! }, cookieFrom(started.cookies[0])))!;
    expect(back.location).toBe("/?gmail=signed-in&from=email");
    // The code is traded using the same return address Google was given.
    expect(tokenRequests[0].get("redirect_uri")).toBe(`${ORIGIN}/api/google/callback`);
    expect(back.cookies.some((cookie) => cookie.startsWith(`${REFRESH_COOKIE}=refresh-1`))).toBe(true);
    expect(back.cookies.some((cookie) => cookie.startsWith(`${STATE_COOKIE}=;`))).toBe(true);
  });

  it("refuses a return it didn't start, without asking Google", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const started = (await start("email"))!;
    // Another site sending the browser here with its own code and check value.
    expect((await callback({ code: "attacker-code", state: "made-up" }, cookieFrom(started.cookies[0])))!.location).toBe("/?gmail=expired&from=email");
    expect((await callback({ code: "attacker-code", state: "made-up" }))!.location).toBe("/?gmail=expired&from=email");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says it was cancelled when Cancel is pressed on Google's page, and failed when Google refuses the code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "invalid_grant" })));
    const started = (await start("reminders"))!;
    const state = new URL(started.location).searchParams.get("state")!;
    const cookie = cookieFrom(started.cookies[0]);
    expect((await callback({ error: "access_denied", state }, cookie))!.location).toBe("/?gmail=cancelled&from=reminders");
    expect((await callback({ code: "old-code", state }, cookie))!.location).toBe("/?gmail=failed&from=reminders");
  });

  it("leaves other addresses alone", async () => {
    expect(await handleGoogleRedirect({ path: "/api/google/refresh", query: new URLSearchParams(), origin: ORIGIN, cookieHeader: undefined }, KEYS)).toBeNull();
  });
});
