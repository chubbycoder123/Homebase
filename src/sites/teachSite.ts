// Asks the Coursework extension to open a website with its picker bar, and waits while you click
// an assignment's name, due date, and done mark there.

import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "../focus/blocking";
import { isGuest } from "../guest";
import type { SiteItem, SiteRecipe } from "./taughtSites";
import { cleanRecipe, cleanSiteItems } from "./taughtSites";

export type TeachAnswer = { kind: "taught"; recipe: SiteRecipe; items: SiteItem[] } | { kind: "cancelled" } | { kind: "error"; message: string } | { kind: "no-extension" };

// The extension says it's on it right away; then you have a while to click through the bar.
const ACK_WAIT_MS = 3000;
const TEACH_WAIT_MS = 15 * 60_000;

// onOpened runs once the site is open in its tab, so the app can say where to look.
export function requestTeach(url: string, onOpened?: () => void): Promise<TeachAnswer> {
  // A guest can't use the extension, which works with the owner's sign-ins.
  if (isGuest()) return Promise.resolve({ kind: "no-extension" });
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    let acknowledged = false;
    const finish = (answer: TeachAnswer) => {
      window.removeEventListener("message", listen);
      window.clearTimeout(ackTimer);
      window.clearTimeout(answerTimer);
      resolve(answer);
    };
    function listen(event: MessageEvent) {
      const data = event.data as { source?: string; type?: string; requestId?: string; error?: unknown; cancelled?: unknown; recipe?: unknown; items?: unknown } | null;
      if (event.source !== window || event.origin !== window.location.origin || data?.source !== EXTENSION_MESSAGE_SOURCE || data.requestId !== requestId) return;
      if (data.type === "teach-opening") {
        acknowledged = true;
      } else if (data.type === "teach-started") {
        if (typeof data.error === "string") finish({ kind: "error", message: data.error });
        else onOpened?.();
      } else if (data.type === "site-taught") {
        if (data.cancelled === true) {
          finish({ kind: "cancelled" });
          return;
        }
        const recipe = cleanRecipe(data.recipe);
        finish(recipe ? { kind: "taught", recipe, items: cleanSiteItems(data.items) } : { kind: "error", message: "The extension sent back something the app couldn't use. Try teaching the site again." });
      }
    }
    window.addEventListener("message", listen);
    // No answer at all means no extension, or one too old to know about this.
    const ackTimer = window.setTimeout(() => {
      if (!acknowledged) finish({ kind: "no-extension" });
    }, ACK_WAIT_MS);
    const answerTimer = window.setTimeout(() => finish({ kind: "error", message: "That took over 15 minutes, so the app stopped waiting. Try Add a website again." }), TEACH_WAIT_MS);
    window.postMessage({ source: APP_MESSAGE_SOURCE, type: "teach-site", requestId, url }, window.location.origin);
  });
}
