// Sending to a phone (ntfy) and building reminder emails. Used by the app and by the cloud reminder
// worker, so nothing here touches the browser.

const NTFY_URL = "https://ntfy.sh/";

export interface Notice {
  title: string;
  message: string;
  urgent: boolean;
  url?: string;
}

export async function sendToPhone(topic: string, notice: Notice): Promise<void> {
  const response = await fetch(NTFY_URL, {
    method: "POST",
    body: JSON.stringify({
      topic,
      title: notice.title,
      message: notice.message,
      priority: notice.urgent ? 4 : 3,
      tags: [notice.urgent ? "rotating_light" : "alarm_clock"],
      ...(notice.url ? { click: notice.url } : {}),
    }),
  });
  if (!response.ok) {
    throw new Error(`The phone notification service answered with an error (${response.status}).`);
  }
}

// Email headers must be plain ASCII, so the subject is encoded (it may contain “quotes” or emoji).
function encodeHeader(text: string): string {
  return `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(text)))}?=`;
}

function base64Url(text: string): string {
  const binary = String.fromCharCode(...new TextEncoder().encode(text));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The email as Gmail's API wants it: a whole message, base64url-encoded.
export function reminderEmailRaw(to: string, notice: Notice, signature = "Sent by Homebase."): string {
  const body = `${notice.message}${notice.url ? `\n\nOpen it: ${notice.url}` : ""}\n\n${signature}`;
  const mime = [`To: ${to}`, `Subject: ${encodeHeader(notice.title)}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit", "", body].join("\r\n");
  return base64Url(mime);
}
