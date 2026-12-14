// Keeps the user signed in to Gmail. Google sends the browser back with a one-time code
// (googleRedirect.ts); this server trades it for a short-lived access token (sent to the page) and a
// long-lived refresh token, which stays in an HttpOnly cookie that page scripts can't read.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const REFRESH_COOKIE = "gmail_refresh";
// Google expires refresh tokens for apps in "Testing" mode after 7 days anyway.
const REFRESH_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export interface AuthResult {
  status: number;
  body: { accessToken: string; expiresAt: number } | { signedOut: true } | { error: string };
  setRefreshToken?: string | null; // a string sets the cookie, null clears it
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

// The Google keys: from .env on the laptop (vite.config.ts), or from Cloudflare online (worker.ts).
export interface GoogleKeys {
  clientId: string | undefined;
  clientSecret: string | undefined;
}

function credentials({ clientId, clientSecret }: GoogleKeys): { clientId: string; clientSecret: string } | null {
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

const MISSING_SECRET: AuthResult = {
  status: 500,
  body: { error: "Staying signed in needs GOOGLE_CLIENT_SECRET: in the .env file on your computer (then restart the app), or as a Cloudflare secret online. See the README." },
};

async function requestTokens(params: Record<string, string>): Promise<GoogleTokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  return (await response.json()) as GoogleTokenResponse;
}

function accessTokenBody(tokens: GoogleTokenResponse) {
  return { accessToken: tokens.access_token!, expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000 };
}

// redirectUri must be the same address the sign-in was sent back to.
export async function exchangeCode(code: unknown, keys: GoogleKeys, redirectUri: string): Promise<AuthResult> {
  const creds = credentials(keys);
  if (!creds) return MISSING_SECRET;
  if (typeof code !== "string" || code.length === 0 || code.length > 2048) {
    return { status: 400, body: { error: "Google sign-in didn't return a valid code. Try signing in again." } };
  }
  try {
    const tokens = await requestTokens({ code, client_id: creds.clientId, client_secret: creds.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" });
    if (!tokens.access_token) {
      return { status: 401, body: { error: `Google sign-in failed (${tokens.error_description ?? tokens.error ?? "unknown error"}).` } };
    }
    return { status: 200, body: accessTokenBody(tokens), setRefreshToken: tokens.refresh_token };
  } catch {
    return { status: 502, body: { error: "Couldn't reach Google. Check your internet connection." } };
  }
}

export async function refreshAccess(refreshToken: string | undefined, keys: GoogleKeys): Promise<AuthResult> {
  const creds = credentials(keys);
  if (!creds) return MISSING_SECRET;
  if (!refreshToken) {
    return { status: 401, body: { error: "Not signed in." } };
  }
  try {
    const tokens = await requestTokens({ refresh_token: refreshToken, client_id: creds.clientId, client_secret: creds.clientSecret, grant_type: "refresh_token" });
    if (!tokens.access_token) {
      // The refresh token was revoked or expired, so forget it.
      return { status: 401, body: { error: "Your Google sign-in expired. Sign in again." }, setRefreshToken: null };
    }
    return { status: 200, body: accessTokenBody(tokens) };
  } catch {
    return { status: 502, body: { error: "Couldn't reach Google. Check your internet connection." } };
  }
}

export async function signOut(refreshToken: string | undefined): Promise<AuthResult> {
  if (refreshToken) {
    try {
      await fetch(REVOKE_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refreshToken }) });
    } catch {
      // Forgetting the cookie below still signs this browser out.
    }
  }
  return { status: 200, body: { signedOut: true }, setRefreshToken: null };
}

export function refreshCookieHeader(token: string | null): string {
  const attributes = "Path=/api/google; HttpOnly; Secure; SameSite=Strict";
  return token ? `${REFRESH_COOKIE}=${encodeURIComponent(token)}; ${attributes}; Max-Age=${REFRESH_COOKIE_MAX_AGE_SECONDS}` : `${REFRESH_COOKIE}=; ${attributes}; Max-Age=0`;
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(value.join("="));
    }
  }
  return undefined;
}
