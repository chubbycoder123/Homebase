// Reads Gmail from the browser with read-only access. Signing in goes to Google's page in the same
// tab (signInReturn.ts, server/googleRedirect.ts); the app's server then keeps a long-lived
// sign-in in a cookie (server/googleAuth.ts) and hands the page short-lived access tokens, so the
// user stays signed in across reloads.

import type { EmailSummary } from "./classify";
import { describe, isForwardedSubject, stripForwardPrefix, unwrapForwarded } from "./forwarded";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const PARALLEL_REQUESTS = 10;

export interface GmailSession {
  accessToken: string;
  expiresAt: number;
}

export const googleClientId: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

async function postToAuthServer(path: string, body: object = {}): Promise<Response> {
  return fetch(`/api/google/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

async function sessionFrom(response: Response): Promise<GmailSession> {
  const body = (await response.json()) as Partial<GmailSession> & { error?: string };
  if (!response.ok || !body.accessToken || !body.expiresAt) {
    throw new Error(body.error ?? `Google sign-in failed (${response.status}).`);
  }
  return { accessToken: body.accessToken, expiresAt: body.expiresAt };
}

// Gets a fresh access token from the saved sign-in. Returns null when there's no saved sign-in.
export async function resumeGmailSession(): Promise<GmailSession | null> {
  const response = await postToAuthServer("refresh");
  if (response.status === 401) {
    return null;
  }
  return sessionFrom(response);
}

export async function signOutOfGmail(): Promise<void> {
  await postToAuthServer("signout");
}

export class GmailAuthError extends Error {}

async function gmailGet<T>(token: string, path: string): Promise<T> {
  const response = await fetch(`${GMAIL_API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) {
    throw new GmailAuthError("Your Gmail sign-in expired. Sign in again.");
  }
  if (!response.ok) {
    throw new Error(`Gmail returned an error (${response.status}). Try again in a moment.`);
  }
  return (await response.json()) as T;
}

interface MessageList {
  messages?: { id: string; threadId: string }[];
}

interface MessagePart {
  mimeType: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: MessagePart[];
}

interface Message {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet: string;
  internalDate: string;
  payload: MessagePart;
}

// Gmail sends snippets with HTML entities such as &#39; for apostrophes.
function decodeEntities(text: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = text;
  return textarea.value;
}

// Message bodies come as base64url-encoded UTF-8.
function decodeBody(data: string): string {
  const binary = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

function findPart(part: MessagePart, mimeType: string): MessagePart | undefined {
  if (part.mimeType === mimeType && part.body?.data) {
    return part;
  }
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

// Prefers the plain-text version of an email; falls back to the text of the HTML version.
function bodyText(message: Message): string | null {
  const plain = findPart(message.payload, "text/plain");
  if (plain?.body?.data) {
    return decodeBody(plain.body.data);
  }
  const html = findPart(message.payload, "text/html");
  if (html?.body?.data) {
    const document = new DOMParser().parseFromString(decodeBody(html.body.data), "text/html");
    document.querySelectorAll("style, script").forEach((element) => element.remove());
    return document.body.innerText || document.body.textContent || "";
  }
  return null;
}

function toSummary(message: Message): EmailSummary {
  const header = (name: string) => message.payload.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
  return {
    id: message.id,
    from: header("from"),
    subject: header("subject") || "(no subject)",
    snippet: decodeEntities(message.snippet),
    date: new Date(Number(message.internalDate)),
    link: `https://mail.google.com/mail/u/0/#all/${message.id}`,
    threadId: message.threadId,
    sentByYou: message.labelIds?.includes("SENT") ?? false,
  };
}

function looksForwarded(summary: EmailSummary): boolean {
  return isForwardedSubject(summary.subject) || /^\s*from\s*:/i.test(summary.snippet);
}

// For a forwarded email, reads the full message to show the original sender and the actual
// message instead of the forwarded "From: … Sent: … To:" details.
async function unwrapIfForwarded(token: string, summary: EmailSummary): Promise<EmailSummary> {
  if (!looksForwarded(summary)) {
    return summary;
  }
  const body = bodyText(await gmailGet<Message>(token, `/messages/${summary.id}?format=full`));
  if (body === null) {
    return { ...summary, subject: stripForwardPrefix(summary.subject) };
  }
  const original = unwrapForwarded(body, summary.subject);
  return { ...summary, from: original.from ?? summary.from, subject: original.subject, snippet: describe(original.text) || summary.snippet };
}

// Searches with Gmail's own search syntax, e.g. "newer_than:14d" or "from:canvas quiz".
export async function searchGmail(token: string, query: string, maxResults: number): Promise<EmailSummary[]> {
  const params = new URLSearchParams({ q: query, maxResults: String(maxResults) });
  const list = await gmailGet<MessageList>(token, `/messages?${params}`);
  const ids = (list.messages ?? []).map((m) => m.id);
  const summaries: EmailSummary[] = [];
  for (let i = 0; i < ids.length; i += PARALLEL_REQUESTS) {
    const batch = ids.slice(i, i + PARALLEL_REQUESTS).map(async (id) => {
      const message = await gmailGet<Message>(token, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`);
      return unwrapIfForwarded(token, toSummary(message));
    });
    summaries.push(...(await Promise.all(batch)));
  }
  return summaries;
}

// The conversations you've sent an email in over the last `days` days, so replies to you can be
// shown as important. Only lists ids, so it's one request.
export async function sentThreadIds(token: string, days: number): Promise<Set<string>> {
  const params = new URLSearchParams({ q: `in:sent newer_than:${days}d`, maxResults: "500" });
  const list = await gmailGet<MessageList>(token, `/messages?${params}`);
  return new Set((list.messages ?? []).map((message) => message.threadId));
}
