// Sets up a test page like a first visit in a real browser: what jsdom lacks is filled in, and the
// app's server answers as if nobody is signed in (no Canvas link, no Gmail, no extension).

import { vi } from "vitest";
import { reloadHealthLog } from "../health/store";

export function setUpTestPage(): void {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Not signed in" }), { status: 401 })));
  // Each test starts with an empty 🩺 Health log, like a first visit.
  reloadHealthLog();
}

// React reports crashes and broken screens as console errors; this collects them (quietly).
export function collectConsoleErrors() {
  return vi.spyOn(console, "error").mockImplementation(() => {});
}
