// Delivers reminders: a desktop notification, a phone notification through ntfy, and an email
// sent from the user's own Gmail.

import { resumeGmailSession } from "../email/gmail";
import type { Notice } from "./channels";
import { reminderEmailRaw } from "./channels";

export type { Notice } from "./channels";
export { sendToPhone } from "./channels";

const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export function sendDesktop(notice: Notice): boolean {
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return false;
  }
  new Notification(notice.title, { body: notice.message });
  return true;
}

export class EmailPermissionError extends Error {}

export async function sendEmail(to: string, notice: Notice): Promise<void> {
  const session = await resumeGmailSession();
  if (!session) {
    throw new EmailPermissionError("Sign in on the Email tab so the app can send reminder emails.");
  }
  const response = await fetch(GMAIL_SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: reminderEmailRaw(to, notice) }),
  });
  if (response.status === 401 || response.status === 403) {
    throw new EmailPermissionError("The app needs your permission to send email. Click “Allow reminder emails”.");
  }
  if (!response.ok) {
    throw new Error(`Gmail couldn't send the reminder (${response.status}).`);
  }
}
