// Asks the Coursework browser extension which assignments you've finished on Canvas, OWL, and
// cs124.org. The extension can ask them with your Edge sign-ins (Illinois doesn't allow access
// tokens for students).

import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "./focus/blocking";
import { isGuest } from "./guest";
import type { Cs124Homework } from "./cs124";
import { cleanCs124Homework } from "./cs124";
import type { OwlAssignment } from "./owl";
import { cleanOwlAssignments } from "./owl";
import type { SiteItem, TaughtSite } from "./sites/taughtSites";
import { cleanSiteItems } from "./sites/taughtSites";

// owlChecked and cs124Checked are false for an extension too old to know OWL or CS 124; owlError
// and cs124Error are set when that site couldn't be checked, though Canvas still was. sites has what
// each taught website listed, or why it couldn't be read, by site id.
export type SiteResult = { items: SiteItem[] } | { error: string };
export type SubmittedAnswer = { kind: "ok"; submitted: string[]; owl: OwlAssignment[]; owlChecked: boolean; owlError?: string; cs124: Cs124Homework[]; cs124Checked: boolean; cs124Error?: string; sites: Record<string, SiteResult> } | { kind: "error"; message: string } | { kind: "no-extension" };

// The extension says it got the request right away; the answer can take longer (it reads every course).
const ACK_WAIT_MS = 3000;
const ANSWER_WAIT_MS = 90_000;
const SITE_WAIT_MS = 45_000;

// onChecking runs once the extension says it's checking, so the app can say so while it waits.
// skip names the built-in sites (like "owl" or "cs124") the extension shouldn't open, and taughtSites
// are the websites to read (the ones turned on).
export function requestSubmitted(onChecking?: () => void, skip: string[] = [], taughtSites: TaughtSite[] = []): Promise<SubmittedAnswer> {
  // A guest never gets the owner's Canvas or OWL, which the extension reads with the owner's sign-ins.
  if (isGuest()) return Promise.resolve({ kind: "no-extension" });
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    let acknowledged = false;
    const finish = (answer: SubmittedAnswer) => {
      window.removeEventListener("message", listen);
      window.clearTimeout(ackTimer);
      window.clearTimeout(answerTimer);
      resolve(answer);
    };
    function listen(event: MessageEvent) {
      const data = event.data as { source?: string; type?: string; requestId?: string; submitted?: unknown; error?: unknown; owlAssignments?: unknown; owlError?: unknown; cs124Homework?: unknown; cs124Error?: unknown; siteResults?: unknown } | null;
      if (event.source !== window || event.origin !== window.location.origin || data?.source !== EXTENSION_MESSAGE_SOURCE || data.requestId !== requestId) return;
      if (data.type === "submissions-checking") {
        acknowledged = true;
        onChecking?.();
      } else if (data.type === "submissions") {
        if (typeof data.error === "string") finish({ kind: "error", message: data.error });
        else
          finish({
            kind: "ok",
            submitted: Array.isArray(data.submitted) ? data.submitted.filter((id): id is string => typeof id === "string") : [],
            owl: cleanOwlAssignments(data.owlAssignments),
            owlChecked: Array.isArray(data.owlAssignments),
            owlError: typeof data.owlError === "string" ? data.owlError : undefined,
            cs124: cleanCs124Homework(data.cs124Homework),
            cs124Checked: Array.isArray(data.cs124Homework),
            cs124Error: typeof data.cs124Error === "string" ? data.cs124Error : undefined,
            sites: cleanSiteResults(data.siteResults, taughtSites),
          });
      }
    }
    window.addEventListener("message", listen);
    // No answer at all means no extension, or one too old to know about this.
    const ackTimer = window.setTimeout(() => {
      if (!acknowledged) finish({ kind: "no-extension" });
    }, ACK_WAIT_MS);
    // Each taught site can take a while to open, one after another.
    const answerTimer = window.setTimeout(() => finish({ kind: "error", message: "Canvas and your homework sites took too long to answer. Click Refresh to try again." }), ANSWER_WAIT_MS + taughtSites.length * SITE_WAIT_MS);
    window.postMessage({ source: APP_MESSAGE_SOURCE, type: "check-submissions", requestId, skip, taughtSites: taughtSites.map(({ id, url, recipe }) => ({ id, url, recipe })) }, window.location.origin);
  });
}

// Only results for the sites that were asked about, each with well-formed items or an error message.
function cleanSiteResults(value: unknown, taughtSites: TaughtSite[]): Record<string, SiteResult> {
  if (typeof value !== "object" || value === null) return {};
  const results: Record<string, SiteResult> = {};
  for (const site of taughtSites) {
    const result = (value as Record<string, unknown>)[site.id] as { items?: unknown; error?: unknown } | undefined;
    if (typeof result?.error === "string") results[site.id] = { error: result.error.slice(0, 200) };
    else if (Array.isArray(result?.items)) results[site.id] = { items: cleanSiteItems(result.items) };
  }
  return results;
}
