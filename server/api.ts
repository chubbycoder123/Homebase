// The app's /api routes, shared by the laptop's dev server (vite.config.ts) and the online
// version (worker.ts). Feed links and sign-in codes are sent in POST bodies rather than URLs so
// they don't end up in server logs.

import { fetchCanvasFeed } from "./canvasFeed.ts";
import type { AuthResult, GoogleKeys } from "./googleAuth.ts";
import { readCookie, REFRESH_COOKIE, refreshAccess, refreshCookieHeader, signOut } from "./googleAuth.ts";

export const MAX_BODY_BYTES = 10_000;

export interface ApiRequest {
  path: string;
  bodyText: string;
  cookieHeader: string | undefined;
}

export interface ApiResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function parseBody(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function authResponse(result: AuthResult): ApiResponse {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (result.setRefreshToken !== undefined) {
    headers["Set-Cookie"] = refreshCookieHeader(result.setRefreshToken);
  }
  return { status: result.status, headers, body: JSON.stringify(result.body) };
}

// Answers a POST to one of the /api routes, or null when the path isn't one of them.
export async function handleApi(request: ApiRequest, keys: GoogleKeys): Promise<ApiResponse | null> {
  const body = parseBody(request.bodyText);
  const refreshToken = readCookie(request.cookieHeader, REFRESH_COOKIE);
  switch (request.path) {
    case "/api/canvas-feed": {
      const result = await fetchCanvasFeed(body.url);
      const contentType = result.status === 200 ? "text/calendar; charset=utf-8" : "text/plain; charset=utf-8";
      return { status: result.status, headers: { "Content-Type": contentType }, body: result.body };
    }
    case "/api/google/refresh":
      return authResponse(await refreshAccess(refreshToken, keys));
    case "/api/google/signout":
      return authResponse(await signOut(refreshToken));
    default:
      return null;
  }
}
