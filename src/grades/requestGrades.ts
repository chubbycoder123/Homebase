// Asks the Coursework extension for your Canvas grades (extension/grades.js). The extension reads
// them with your Canvas sign-in in this browser, since Illinois doesn't give students access tokens.

import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "../focus/blocking";
import { isGuest } from "../guest";
import type { FetchedClass } from "./grades";
import { cleanFetched } from "./grades";

export type GradesAnswer = { kind: "ok"; classes: FetchedClass[] } | { kind: "error"; message: string } | { kind: "no-extension" };

// The extension says it got the request right away; reading every class can take a while.
export const GRADES_ACK_MS = 3000;
export const GRADES_ANSWER_MS = 60_000;

export function requestGrades(): Promise<GradesAnswer> {
  // A guest never gets the owner's grades.
  if (isGuest()) return Promise.resolve({ kind: "no-extension" });
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    let acknowledged = false;
    const finish = (answer: GradesAnswer) => {
      window.removeEventListener("message", listen);
      window.clearTimeout(ackTimer);
      window.clearTimeout(answerTimer);
      resolve(answer);
    };
    function listen(event: MessageEvent) {
      const data = event.data as { source?: string; type?: string; requestId?: string; grades?: unknown; error?: unknown } | null;
      if (event.source !== window || event.origin !== window.location.origin || data?.source !== EXTENSION_MESSAGE_SOURCE || data.requestId !== requestId) return;
      if (data.type === "grades-checking") acknowledged = true;
      else if (data.type === "grades") finish(typeof data.error === "string" ? { kind: "error", message: data.error.slice(0, 200) } : { kind: "ok", classes: cleanFetched(data.grades) });
    }
    window.addEventListener("message", listen);
    // No answer means no extension, or one from before grades (1.9.0).
    const ackTimer = window.setTimeout(() => {
      if (!acknowledged) finish({ kind: "no-extension" });
    }, GRADES_ACK_MS);
    const answerTimer = window.setTimeout(() => finish({ kind: "error", message: "Canvas took too long to answer. Click Refresh to try again." }), GRADES_ANSWER_MS);
    window.postMessage({ source: APP_MESSAGE_SOURCE, type: "check-grades", requestId }, window.location.origin);
  });
}
