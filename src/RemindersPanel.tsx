import { useState } from "react";
import { startGmailSignIn, takeSignInMessage } from "./email/signInReturn";
import type { ReminderSettings } from "./reminders/reminders";
import { isValidEmail, isValidTopic, newNtfyTopic } from "./reminders/reminders";
import { deliver } from "./reminders/useReminders";
import type { ReminderLogEntry } from "./storage";
import CloudReminders from "./CloudReminders";
import type { CloudSettings } from "./reminders/cloud";
import type { SyncState } from "./reminders/useCloudSync";

interface RemindersPanelProps {
  cloud: CloudSettings;
  onCloudChange: (cloud: CloudSettings) => void;
  cloudSync: { state: SyncState; syncNow: () => Promise<void> };
  settings: ReminderSettings;
  onChange: (settings: ReminderSettings) => void;
  log: ReminderLogEntry[];
  onClose: () => void;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export default function RemindersPanel({ settings, onChange, log, cloud, onCloudChange, cloudSync, onClose }: RemindersPanelProps) {
  const [emailDraft, setEmailDraft] = useState(settings.emailAddress);
  const [emailError, setEmailError] = useState("");
  // Coming back from Google's page says how it went (signInReturn.ts).
  const [status, setStatus] = useState(() => takeSignInMessage("reminders", "Thanks! The app can now send reminder emails from your Gmail."));
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "denied"));

  function update(changes: Partial<ReminderSettings>) {
    onChange({ ...settings, ...changes });
  }

  async function allowDesktop() {
    if ("Notification" in window) {
      setPermission(await Notification.requestPermission());
    }
  }

  function setUpPhone() {
    update({ phone: true, ntfyTopic: settings.ntfyTopic || newNtfyTopic() });
  }

  function saveEmail() {
    if (!isValidEmail(emailDraft)) {
      setEmailError("That doesn't look like an email address.");
      return;
    }
    setEmailError("");
    update({ email: true, emailAddress: emailDraft.trim() });
  }

  function allowEmails() {
    startGmailSignIn("reminders");
  }

  async function sendTest() {
    setStatus("Sending a test reminder…");
    const result = await deliver({ title: "Test reminder from Homebase", message: "If you can read this, reminders reach you here.", urgent: false }, settings);
    setStatus(result);
  }

  return (
    <section className="theme-editor reminders-panel" aria-labelledby="reminders-title">
      <div className="section-header">
        <h2 id="reminders-title">Reminders</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">
        Reminders for unfinished assignments and big events. The app sends them while it's open; set up cloud reminders below to get them by email even when it's closed.
      </p>

      <h3>When</h3>
      <label className="checkbox">
        <input type="checkbox" checked={settings.dayBefore} onChange={(event) => update({ dayBefore: event.target.checked })} />1 day before
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.hourBefore} onChange={(event) => update({ hourBefore: event.target.checked })} />1 hour before
      </label>

      <h3>Where</h3>
      <div className="reminder-destination">
        <label className="checkbox">
          <input type="checkbox" checked={settings.desktop} onChange={(event) => update({ desktop: event.target.checked })} />
          This computer (a pop-up notification)
        </label>
        {settings.desktop && permission !== "granted" && (
          <p className="help">
            {permission === "denied" ? "Notifications are blocked for this site. Allow them in your browser's site settings." : "Your browser needs your OK first. "}
            {permission !== "denied" && (
              <button type="button" className="link-button" onClick={() => void allowDesktop()}>
                Allow notifications
              </button>
            )}
          </p>
        )}
      </div>

      <div className="reminder-destination">
        <label className="checkbox">
          <input type="checkbox" checked={settings.phone} onChange={(event) => (event.target.checked ? setUpPhone() : update({ phone: false }))} />
          My phone (free ntfy app)
        </label>
        {settings.phone && isValidTopic(settings.ntfyTopic) && (
          <ol className="setup-steps">
            <li>
              Install the free <strong>ntfy</strong> app from the App Store or Google Play.
            </li>
            <li>
              In the app, tap <strong>+</strong> and subscribe to this topic:{" "}
              <code className="topic">{settings.ntfyTopic}</code>{" "}
              <button type="button" className="link-button" onClick={() => void navigator.clipboard?.writeText(settings.ntfyTopic)}>
                Copy
              </button>
            </li>
            <li>Keep the topic private: anyone who knows it can read your reminders.</li>
          </ol>
        )}
      </div>

      <div className="reminder-destination">
        <label className="checkbox">
          <input type="checkbox" checked={settings.email} onChange={(event) => (event.target.checked ? saveEmail() : update({ email: false }))} />
          Email (sent from your Gmail)
        </label>
        <div className="daily-add">
          <label htmlFor="reminder-email" className="visually-hidden">
            Email address for reminders
          </label>
          <input
            id="reminder-email"
            type="email"
            placeholder="Where to send reminders, e.g. you@illinois.edu"
            value={emailDraft}
            onChange={(event) => {
              setEmailDraft(event.target.value);
              setEmailError("");
            }}
            aria-invalid={emailError !== ""}
          />
          <button type="button" className="small" onClick={saveEmail}>
            Save
          </button>
        </div>
        {emailError && (
          <p className="field-error" role="alert">
            {emailError}
          </p>
        )}
        {settings.email && (
          <p className="help">
            Google needs your OK for the app to send email.{" "}
            <button type="button" className="link-button" onClick={allowEmails}>
              Allow reminder emails
            </button>
          </p>
        )}
      </div>

      <div className="theme-footer">
        <button type="button" className="small" onClick={() => void sendTest()}>
          Send a test reminder
        </button>
      </div>
      {status && (
        <p className="help" role="status">
          {status}
        </p>
      )}

      <CloudReminders cloud={cloud} onChange={onCloudChange} sync={cloudSync} />

      {log.length > 0 && (
        <>
          <h3>Recently sent</h3>
          <ul className="reminder-log">
            {log.slice(0, 5).map((entry) => (
              <li key={`${entry.sentAt}-${entry.title}`}>
                <span className="reminder-log-time">{timeFormat.format(entry.sentAt)}</span> {entry.title}
                <span className="reminder-log-result"> · {entry.result}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
