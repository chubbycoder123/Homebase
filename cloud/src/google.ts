// The worker's own Gmail connection: a send-only permission, saved as a refresh token in the
// worker's storage, used to email reminders while the app is closed.

import type { Notice } from "../../src/reminders/channels";
import { reminderEmailRaw } from "../../src/reminders/channels";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  // Where Google sends you back after you allow it: this worker's /google/callback.
  redirectUri: string;
}

// Google said the saved permission no longer works (expired or taken back), so it must be connected again.
export class GmailDisconnectedError extends Error {}

export function consentUrl(config: GoogleConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: SEND_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

async function tokenRequest(fields: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    if (data.error === "invalid_grant") throw new GmailDisconnectedError("Google's permission to send email has expired. Connect Gmail to the cloud again.");
    throw new Error(`Google answered with an error (${response.status}${typeof data.error === "string" ? `: ${data.error}` : ""}).`);
  }
  return data;
}

// Trades the one-time code from Google's consent page for a long-lived refresh token.
export async function exchangeCode(config: GoogleConfig, code: string): Promise<string> {
  const data = await tokenRequest({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: "authorization_code" });
  if (typeof data.refresh_token !== "string") throw new Error("Google didn't send a lasting permission. Try connecting again.");
  return data.refresh_token;
}

export async function sendGmail(config: GoogleConfig, refreshToken: string, to: string, notice: Notice): Promise<void> {
  const data = await tokenRequest({ refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret, grant_type: "refresh_token" });
  if (typeof data.access_token !== "string") throw new Error("Google didn't send an access token.");
  const response = await fetch(SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: reminderEmailRaw(to, notice, "Sent by Homebase's cloud reminders.") }),
  });
  if (response.status === 401 || response.status === 403) throw new GmailDisconnectedError("Gmail refused to send. Connect Gmail to the cloud again.");
  if (!response.ok) throw new Error(`Gmail couldn't send the reminder (${response.status}).`);
}
