// A stand-in for the Coursework browser extension in screen tests: it answers the app's messages
// the way the extension's helper script does, with whatever answers a test gives it.

import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "../focus/blocking";

type Message = { source?: string; type?: string; requestId?: string; [key: string]: unknown };
type TeachAnswer = { cancelled: true } | { error: string } | { recipe: unknown; items: unknown[] };
type CheckAnswer = Record<string, unknown>;

export interface FakeExtension {
  // Every message the app sent to the extension, in order.
  received: Message[];
  uninstall: () => void;
}

function reply(data: Message) {
  window.dispatchEvent(new MessageEvent("message", { data: { source: EXTENSION_MESSAGE_SOURCE, ...data }, origin: window.location.origin, source: window }));
}

export function installFakeExtension({ teach, check }: { teach?: (url: string) => TeachAnswer; check?: (message: Message) => CheckAnswer }): FakeExtension {
  const received: Message[] = [];
  function listen(event: MessageEvent) {
    const data = event.data as Message | null;
    if (data?.source !== APP_MESSAGE_SOURCE) return;
    received.push(data);
    const requestId = data.requestId;
    if (data.type === "teach-site" && teach) {
      reply({ type: "teach-opening", requestId });
      const answer = teach(String(data.url));
      setTimeout(() => {
        if ("error" in answer) {
          reply({ type: "teach-started", requestId, error: answer.error });
          return;
        }
        reply({ type: "teach-started", requestId });
        setTimeout(() => reply({ type: "site-taught", requestId, ...answer }), 0);
      }, 0);
    } else if (data.type === "check-submissions" && check) {
      reply({ type: "submissions-checking", requestId });
      setTimeout(() => reply({ type: "submissions", requestId, submitted: [], ...check(data) }), 0);
    }
  }
  window.addEventListener("message", listen);
  return { received, uninstall: () => window.removeEventListener("message", listen) };
}

// A date the way many sites write it, some days from today ("11/09/2026").
export function siteDate(daysFromToday: number): string {
  const day = new Date();
  day.setDate(day.getDate() + daysFromToday);
  return `${String(day.getMonth() + 1).padStart(2, "0")}/${String(day.getDate()).padStart(2, "0")}/${day.getFullYear()}`;
}
