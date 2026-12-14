// The online version of the app (Cloudflare, see wrangler.toml): serves the built app from dist/
// and answers the /api routes the laptop's dev server answers.

import { handleApi, MAX_BODY_BYTES } from "./api.ts";
import { handleGoogleRedirect } from "./googleRedirect.ts";

interface Env {
  // Cloudflare's static file server for dist/.
  ASSETS: { fetch(request: Request): Promise<Response> };
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const keys = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
    if (request.method === "GET" && path.startsWith("/api/google/")) {
      const redirect = await handleGoogleRedirect({ path, query: url.searchParams, origin: url.origin, cookieHeader: request.headers.get("Cookie") ?? undefined }, keys);
      if (redirect) {
        const headers = new Headers({ Location: redirect.location, "Cache-Control": "no-store" });
        for (const cookie of redirect.cookies) headers.append("Set-Cookie", cookie);
        return new Response(null, { status: redirect.status, headers });
      }
    }
    if (request.method === "POST" && path.startsWith("/api/")) {
      const bodyText = await request.text();
      if (bodyText.length > MAX_BODY_BYTES) {
        return new Response("That request is too large.", { status: 413 });
      }
      const answer = await handleApi({ path, bodyText, cookieHeader: request.headers.get("Cookie") ?? undefined }, keys);
      if (answer) {
        return new Response(answer.body, { status: answer.status, headers: answer.headers });
      }
    }
    return env.ASSETS.fetch(request);
  },
};
