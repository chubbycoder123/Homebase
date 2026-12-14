/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import type { IncomingMessage } from "node:http";
import type { Connect, Plugin } from "vite";
import { defineConfig, loadEnv } from "vite";
import { handleApi, MAX_BODY_BYTES } from "./server/api.ts";
import { handleGoogleRedirect } from "./server/googleRedirect.ts";
import type { GoogleKeys } from "./server/googleAuth.ts";

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString();
      if (body.length > MAX_BODY_BYTES) {
        request.destroy();
      }
    });
    request.on("end", () => resolve(body));
  });
}

// Serves the /api routes (server/api.ts) while developing (npm run dev) and previewing (npm run preview).
function apiRoutes(keys: GoogleKeys): Plugin {
  const apiMiddleware: Connect.NextHandleFunction = (request, response, next) => {
    const path = request.url;
    if (request.method === "GET" && path?.startsWith("/api/google/")) {
      const url = new URL(path, `http://${request.headers.host}`);
      void handleGoogleRedirect({ path: url.pathname, query: url.searchParams, origin: url.origin, cookieHeader: request.headers.cookie }, keys).then((redirect) => {
        if (!redirect) {
          next();
          return;
        }
        response.statusCode = redirect.status;
        response.setHeader("Location", redirect.location);
        response.setHeader("Set-Cookie", redirect.cookies);
        response.end();
      });
      return;
    }
    if (request.method !== "POST" || !path?.startsWith("/api/")) {
      next();
      return;
    }
    void readBody(request).then(async (bodyText) => {
      const answer = await handleApi({ path, bodyText, cookieHeader: request.headers.cookie }, keys);
      if (!answer) {
        next();
        return;
      }
      response.statusCode = answer.status;
      for (const [name, value] of Object.entries(answer.headers)) {
        response.setHeader(name, value);
      }
      response.end(answer.body);
    });
  };
  return {
    name: "api-routes",
    configureServer(server) {
      server.middlewares.use(apiMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(apiMiddleware);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Vite only exposes VITE_ variables to the page; the /api routes get the Google keys from here.
  const env = loadEnv(mode, process.cwd(), "");
  // Placeholders ("paste-...-here", or .env.example's "your-...") count as not set yet.
  const setValue = (key: string) => (env[key] && !/^(paste-|your-)/.test(env[key]) ? env[key] : undefined);
  const keys = { clientId: setValue("VITE_GOOGLE_CLIENT_ID"), clientSecret: setValue("GOOGLE_CLIENT_SECRET") };
  return {
    plugins: [react(), apiRoutes(keys)],
    // React goes in its own file: it's the same in every build, so browsers keep it cached, and
    // the app's own file stays under Vite's 500 KB warning.
    build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }] } } } },
    // Tests never talk to Google, so they use a made-up client ID and pass the same with or without
    // a .env file (which a fresh clone doesn't have).
    // At most half the processor at once, and 15 seconds a test instead of 5: with every core busy, a
    // laptop that's slower than usual timed out dozens of tests that pass alone, mostly the ones that
    // open every tab or panel (2026-11-11). A test that's really stuck still fails.
    test: { env: { VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com" }, maxWorkers: "50%", testTimeout: 15_000 },
  };
});
