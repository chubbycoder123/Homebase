// Signing in to Gmail in the same tab, without a pop-up (2026-11-13). Google's pop-up sign-in failed
// for a classmate in Chrome: the pop-up lost its link back to the app, so Google's script reported
// "closed" while it was still open. Now the Email tab goes to /api/google/start, which sends the
// browser to Google's page; Google sends it back to /api/google/callback with a one-time code, and
// the app comes back on the tab that started it (?gmail=…).
//
// A random value (state) goes to Google and into a short-lived cookie, and the callback only
// accepts a code that comes back with the same value, so another site can't finish a sign-in this
// browser didn't start.

import type { GoogleKeys } from "./googleAuth.ts";
import { exchangeCode, readCookie, refreshCookieHeader } from "./googleAuth.ts";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
// Reading mail, plus sending reminder emails from the user's own account. The app never deletes or changes mail.
export const GMAIL_SCOPES = "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send";
export const STATE_COOKIE = "gmail_state";
const STATE_MAX_AGE_SECONDS = 10 * 60;

// Where in the app the sign-in started, so it comes back there.
export type SignInFrom = "email" | "reminders";
// What the app shows when it comes back (src/email/signInReturn.ts).
export type SignInOutcome = "signed-in" | "cancelled" | "expired" | "failed" | "setup";

export interface RedirectRequest {
  path: string;
  query: URLSearchParams;
  // The app's own address, like https://coursework-dashboard.coursework.workers.dev.
  origin: string;
  cookieHeader: string | undefined;
}

export interface RedirectResponse {
  status: 302;
  location: string;
  cookies: string[];
}

export function callbackUrl(origin: string): string {
  return `${origin}/api/google/callback`;
}

function stateCookie(value: string | null): string {
  // Lax, not Strict: the browser has to send it when Google sends it back here.
  const attributes = "Path=/api/google; HttpOnly; Secure; SameSite=Lax";
  return value ? `${STATE_COOKIE}=${value}; ${attributes}; Max-Age=${STATE_MAX_AGE_SECONDS}` : `${STATE_COOKIE}=; ${attributes}; Max-Age=0`;
}

function backToApp(from: SignInFrom, outcome: SignInOutcome, cookies: string[]): RedirectResponse {
  return { status: 302, location: `/?gmail=${outcome}&from=${from}`, cookies };
}

function randomState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function signInFrom(value: string | null | undefined): SignInFrom {
  return value === "reminders" ? "reminders" : "email";
}

// Answers a GET to /api/google/start or /api/google/callback, or null for any other path.
export async function handleGoogleRedirect(request: RedirectRequest, keys: GoogleKeys): Promise<RedirectResponse | null> {
  if (request.path === "/api/google/start") {
    const from = signInFrom(request.query.get("from"));
    if (!keys.clientId || !keys.clientSecret) return backToApp(from, "setup", []);
    const state = randomState();
    const params = new URLSearchParams({
      client_id: keys.clientId,
      redirect_uri: callbackUrl(request.origin),
      response_type: "code",
      scope: GMAIL_SCOPES,
      // A long-lived sign-in, asked for every time so Google always hands one over.
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    });
    return { status: 302, location: `${AUTH_URL}?${params}`, cookies: [stateCookie(`${state}.${from}`)] };
  }

  if (request.path === "/api/google/callback") {
    const [expected = "", savedFrom] = (readCookie(request.cookieHeader, STATE_COOKIE) ?? "").split(".");
    const from = signInFrom(savedFrom);
    const clearState = stateCookie(null);
    const given = request.query.get("state") ?? "";
    if (!expected || given !== expected) return backToApp(from, "expired", [clearState]);
    // Google says why it didn't sign in, like access_denied when Cancel was pressed on its page.
    if (request.query.get("error")) return backToApp(from, "cancelled", [clearState]);
    const result = await exchangeCode(request.query.get("code"), keys, callbackUrl(request.origin));
    if (result.status !== 200) return backToApp(from, result.status === 500 ? "setup" : "failed", [clearState]);
    const cookies = [clearState];
    if (result.setRefreshToken) cookies.push(refreshCookieHeader(result.setRefreshToken));
    return backToApp(from, "signed-in", cookies);
  }

  return null;
}
