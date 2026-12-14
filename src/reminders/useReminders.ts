import { useEffect, useRef } from "react";
import type { ReminderLogEntry } from "../storage";
import { loadSentReminderKeys, saveSentReminderKeys } from "../storage";
import type { DueReminder, ReminderItem, ReminderSettings } from "./reminders";
import { dueReminders, reminderMessage, reminderTitle } from "./reminders";
import type { Notice } from "./send";
import { sendDesktop, sendEmail, sendToPhone } from "./send";

const CHECK_EVERY_MS = 60 * 1000;

// Sends one reminder everywhere it's turned on, and describes what happened for the log.
export async function deliver(notice: Notice, settings: ReminderSettings, includeDesktop = settings.desktop): Promise<string> {
  const results: string[] = [];
  if (includeDesktop) {
    results.push(sendDesktop(notice) ? "this computer" : "this computer (notifications blocked)");
  }
  const attempts: [string, () => Promise<void>][] = [];
  if (settings.phone) attempts.push(["phone", () => sendToPhone(settings.ntfyTopic, notice)]);
  if (settings.email) attempts.push(["email", () => sendEmail(settings.emailAddress, notice)]);
  for (const [name, send] of attempts) {
    try {
      await send();
      results.push(name);
    } catch (error) {
      results.push(`${name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  return results.length > 0 ? `Sent to ${results.join(", ")}` : "No destinations are turned on";
}

// While the app is open, checks every minute for reminders that are due and sends them.
// When cloudHandles is true, the cloud worker sends the email reminders (even with the app closed),
// so the app sends only desktop and phone ones itself and no email arrives twice.
export function useReminders(items: ReminderItem[], settings: ReminderSettings, onSent: (entry: ReminderLogEntry) => void, cloudHandles = false) {
  // The latest values, read by the timer without restarting it.
  const latest = useRef({ items, settings, onSent, cloudHandles });
  latest.current = { items, settings, onSent, cloudHandles };

  useEffect(() => {
    let running = false;
    async function check() {
      if (running) return;
      running = true;
      try {
        const { items: currentItems, settings: savedSettings, onSent: log, cloudHandles: cloud } = latest.current;
        const currentSettings = cloud ? { ...savedSettings, email: false } : savedSettings;
        const now = new Date();
        const sent = loadSentReminderKeys();
        const due: DueReminder[] = dueReminders(currentItems, currentSettings, sent, now);
        if (due.length === 0) return;
        // Recorded before sending, so a slow send can't cause a duplicate on the next check.
        due.forEach((reminder) => sent.add(reminder.key));
        saveSentReminderKeys(sent);
        for (const reminder of due) {
          const notice = { title: reminderTitle(reminder, now), message: reminderMessage(reminder, now), urgent: reminder.timing === "hour", url: reminder.item.url };
          log({ sentAt: Date.now(), title: notice.title, result: await deliver(notice, currentSettings) });
        }
      } finally {
        running = false;
      }
    }
    void check();
    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);
}
