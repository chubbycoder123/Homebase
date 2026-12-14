import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import { CanvasError, fetchSubmitted, isDone, nextPage, parseCanvasJson } from "./canvas.js";

const canvasJson = (body: unknown, link?: string) =>
  new Response(`while(1);${JSON.stringify(body)}`, { headers: { "Content-Type": "application/json; charset=utf-8", ...(link ? { Link: link } : {}) } });

describe("fetchSubmitted", () => {
  it("lists submitted assignments from every course with the browser's Canvas sign-in, following pages", async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes("/users/self/courses")) return canvasJson([{ id: 1 }, { id: 2 }]);
      if (url.includes("/courses/1/assignments") && !url.includes("page=2"))
        return canvasJson(
          [
            { id: 11, submission: { submitted_at: "2026-10-20T10:00:00Z", workflow_state: "submitted" } },
            { id: 12, submission: { submitted_at: null, workflow_state: "unsubmitted" } },
          ],
          '<https://canvas.illinois.edu/api/v1/courses/1/assignments?page=2>; rel="next"',
        );
      if (url.includes("page=2")) return canvasJson([{ id: 13, submission: { workflow_state: "graded" } }]);
      return canvasJson([{ id: 21, submission: { excused: true } }, { id: 22 }]);
    });
    expect(await fetchSubmitted(fetchFn)).toEqual(["event-assignment-11", "event-assignment-13", "event-assignment-21"]);
    // Uses the browser's Canvas sign-in (cookies), never a token.
    expect(fetchFn.mock.calls.every(([, init]) => (init as RequestInit).credentials === "include")).toBe(true);
  });

  it("asks you to sign in to Canvas when the browser is signed out", async () => {
    const signedOut = async () => new Response("<html>Log in</html>", { headers: { "Content-Type": "text/html" } });
    await expect(fetchSubmitted(signedOut)).rejects.toThrow(CanvasError);
    await expect(fetchSubmitted(signedOut)).rejects.toThrow("Sign in to Canvas");
    await expect(fetchSubmitted(async () => new Response("", { status: 401 }))).rejects.toThrow("Sign in to Canvas");
  });
});

describe("helpers", () => {
  it("reads Canvas's protected JSON and counts submitted, graded, being reviewed, and excused work as done", () => {
    expect(parseCanvasJson('while(1);[{"id":1}]')).toEqual([{ id: 1 }]);
    expect(parseCanvasJson("[2]")).toEqual([2]);
    expect(isDone({ submitted_at: "2026-10-20" })).toBe(true);
    expect(isDone({ workflow_state: "pending_review" })).toBe(true);
    expect(isDone({ excused: true })).toBe(true);
    expect(isDone({ workflow_state: "unsubmitted", submitted_at: null })).toBe(false);
    expect(isDone(null)).toBe(false);
  });

  it("only follows next-page links that stay on Canvas's API", () => {
    expect(nextPage('<https://canvas.illinois.edu/api/v1/x?page=2>; rel="next"')).toBe("https://canvas.illinois.edu/api/v1/x?page=2");
    expect(nextPage('<https://evil.example/api/v1/x>; rel="next"')).toBeNull();
    expect(nextPage(null)).toBeNull();
  });
});
