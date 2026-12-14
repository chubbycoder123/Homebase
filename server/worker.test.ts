// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { CANVAS_USER_AGENT } from "./canvasFeed";
import worker from "./worker";

function fakeEnv(keys: { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string } = {}) {
  const assets = vi.fn(async () => new Response("<!doctype html>the app", { status: 200 }));
  return { env: { ASSETS: { fetch: assets }, ...keys }, assets };
}

function post(path: string, body: string, headers: Record<string, string> = {}) {
  return new Request(`https://dashboard.example.workers.dev${path}`, { method: "POST", body, headers });
}

describe("the online version", () => {
  it("serves the app's pages from the built files", async () => {
    const { env, assets } = fakeEnv();
    const response = await worker.fetch(new Request("https://dashboard.example.workers.dev/"), env);
    expect(await response.text()).toContain("the app");
    expect(assets).toHaveBeenCalledOnce();
  });

  it("only fetches real Canvas feed links", async () => {
    const { env, assets } = fakeEnv();
    const response = await worker.fetch(post("/api/canvas-feed", JSON.stringify({ url: "https://example.com/steal" })), env);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Canvas calendar feed link");
    expect(assets).not.toHaveBeenCalled();
  });

  it("says what's asking when it fetches a feed, since Canvas refuses requests that don't (403)", async () => {
    const { env } = fakeEnv();
    const canvas = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("BEGIN:VCALENDAR", { status: 200 }));
    const feed = "https://canvas.illinois.edu/feeds/calendars/user_abc123.ics";
    const response = await worker.fetch(post("/api/canvas-feed", JSON.stringify({ url: feed })), env);
    expect(response.status).toBe(200);
    expect(new Headers(canvas.mock.calls[0][1]?.headers).get("User-Agent")).toBe(CANVAS_USER_AGENT);
    canvas.mockRestore();
  });

  it("says the Google secret is missing instead of failing mysteriously", async () => {
    const { env } = fakeEnv({ GOOGLE_CLIENT_ID: "id" });
    const response = await worker.fetch(new Request("https://dashboard.example.workers.dev/api/google/start?from=email"), env);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?gmail=setup&from=email");
  });

  it("sends sign-in to Google with its own return address and a one-time check value", async () => {
    const { env, assets } = fakeEnv({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" });
    const response = await worker.fetch(new Request("https://dashboard.example.workers.dev/api/google/start?from=reminders"), env);
    const google = new URL(response.headers.get("Location")!);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe("https://dashboard.example.workers.dev/api/google/callback");
    expect(response.headers.get("Set-Cookie")).toContain(`gmail_state=${google.searchParams.get("state")}.reminders`);
    expect(assets).not.toHaveBeenCalled();
  });

  it("forgets the saved Google sign-in on sign-out", async () => {
    const { env } = fakeEnv({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" });
    const response = await worker.fetch(post("/api/google/signout", "{}"), env);
    expect(response.status).toBe(200);
    expect(response.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it("turns away oversized requests and passes unknown paths to the built files", async () => {
    const { env, assets } = fakeEnv();
    expect((await worker.fetch(post("/api/canvas-feed", "x".repeat(20_000)), env)).status).toBe(413);
    await worker.fetch(post("/api/nothing-here", "{}"), env);
    expect(assets).toHaveBeenCalledOnce();
  });
});
