import { useEffect, useState } from "react";
import { formatDateTime } from "./format";
import type { CloudSettings, CloudStatus } from "./reminders/cloud";
import { cloudRequest, linkCode, newSyncKey, normalizeWorkerUrl, parseLinkCode } from "./reminders/cloud";
import type { SyncState } from "./reminders/useCloudSync";
import { useSyncStatus } from "./sync/status";

interface CloudRemindersProps {
  cloud: CloudSettings;
  onChange: (cloud: CloudSettings) => void;
  sync: { state: SyncState; syncNow: () => Promise<void> };
}

const ago = (time: number) => (time ? formatDateTime(new Date(time), false) : "never");

// The cloud reminder worker: where it is, the key it shares with the app, Gmail, and how it's doing.
export default function CloudReminders({ cloud, onChange, sync }: CloudRemindersProps) {
  const [urlDraft, setUrlDraft] = useState(cloud.url);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [codeDraft, setCodeDraft] = useState("");
  const [showingCode, setShowingCode] = useState(false);
  const deviceSync = useSyncStatus();

  async function refreshStatus() {
    try {
      setStatus(await cloudRequest<CloudStatus>(cloud, "/status"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't reach the worker.");
    }
  }

  // The sync key is made once and saved right away, so the one copied into the worker stays valid.
  const key = cloud.key;
  useEffect(() => {
    if (!cloud.key) onChange({ ...cloud, key: newSyncKey() });
  }, [cloud, onChange]);

  // Checks the worker when the panel opens and whenever cloud reminders are turned on.
  useEffect(() => {
    if (!cloud.connected) return;
    cloudRequest<CloudStatus>(cloud, "/status")
      .then(setStatus)
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Couldn't reach the worker."));
  }, [cloud]);

  function connect() {
    const url = normalizeWorkerUrl(urlDraft);
    if (!url) {
      setMessage("Paste the worker's address. It starts with https:// and ends in .workers.dev.");
      return;
    }
    void connectTo({ url, key }, "Connected. The cloud now emails your reminders, even when the app is closed.");
  }

  function connectWithCode() {
    const linked = parseLinkCode(codeDraft);
    if (!linked) {
      setMessage("That isn't a link code. On your other device, open 🔔 Reminders → Link another device and copy the whole code.");
      return;
    }
    void connectTo(linked, "Connected. Your things from the other device will appear here in a moment.");
  }

  async function connectTo(where: Pick<CloudSettings, "url" | "key">, connectedMessage: string) {
    setBusy(true);
    setMessage("Connecting…");
    const target = { ...where, connected: true };
    try {
      setStatus(await cloudRequest<CloudStatus>(target, "/status"));
      onChange(target);
      setMessage(connectedMessage);
      // Sends the list right away instead of waiting for the next change.
      window.setTimeout(() => void sync.syncNow(), 0);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't connect.");
    } finally {
      setBusy(false);
    }
  }

  async function connectGmail() {
    try {
      const { url } = await cloudRequest<{ url: string }>(cloud, "/google/start", {});
      window.open(url, "_blank", "noopener");
      setMessage("Approve sending in the Google tab, then come back and click Check status.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't start connecting Gmail.");
    }
  }

  async function sendTest() {
    setMessage("Sending a test from the cloud…");
    try {
      await sync.syncNow();
      const { result } = await cloudRequest<{ result: string }>(cloud, "/test", {});
      setMessage(result);
      void refreshStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The test didn't send.");
    }
  }

  return (
    <div className="cloud-reminders">
      <h3>☁️ Cloud reminders (even when the app is closed)</h3>
      {!cloud.connected ? (
        <>
          <p className="help">
            A small free Cloudflare worker checks every 5 minutes and emails your reminders, so they reach your phone's mail app even when this app is closed. It uses
            what this app syncs to it (including check-offs and snoozes) plus your Canvas feed. Setup steps are in <code>cloud/README.md</code>.
          </p>
          <p className="help">
            Your sync key (save it in the worker as SYNC_KEY): <code className="topic">{key}</code>{" "}
            <button type="button" className="link-button" onClick={() => void navigator.clipboard?.writeText(key)}>
              Copy
            </button>
          </p>
          <div className="daily-add">
            <label htmlFor="worker-url" className="visually-hidden">
              Worker address
            </label>
            <input
              id="worker-url"
              type="url"
              placeholder="https://coursework-reminders.yourname.workers.dev"
              value={urlDraft}
              onChange={(event) => {
                setUrlDraft(event.target.value);
                setMessage("");
              }}
            />
            <button type="button" className="small" onClick={connect} disabled={busy}>
              Connect
            </button>
          </div>
          <p className="help">Already set up on another device? Paste its link code to share the same reminders and keep everything in step.</p>
          <div className="daily-add">
            <label htmlFor="link-code" className="visually-hidden">
              Link code from your other device
            </label>
            <input
              id="link-code"
              type="text"
              autoComplete="off"
              placeholder="Link code from your other device"
              value={codeDraft}
              onChange={(event) => {
                setCodeDraft(event.target.value);
                setMessage("");
              }}
            />
            <button type="button" className="small" onClick={connectWithCode} disabled={busy}>
              Use code
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="help">
            Connected to <code>{cloud.url.replace("https://", "")}</code>. The cloud sends reminder emails; this app still sends desktop and phone (ntfy) ones while it's open.
          </p>
          <ul className="cloud-status">
            <li>
              Last synced: {ago(sync.state.lastSyncAt || status?.lastSyncAt || 0)}
              {sync.state.error && <span className="field-error"> · {sync.state.error}</span>}
            </li>
            <li>Cloud last checked: {ago(status?.lastRunAt ?? 0)}{status?.lastError && <span className="field-error"> · {status.lastError}</span>}</li>
            <li>
              Other devices: {deviceSync.error ? <span className="field-error">{deviceSync.error}</span> : deviceSync.waiting ? "changes from your other device will appear when you're done here" : `in step as of ${ago(deviceSync.lastSyncAt)}`}{" "}
              <button type="button" className="link-button" onClick={() => setShowingCode(!showingCode)} aria-expanded={showingCode}>
                {showingCode ? "Hide link code" : "Link another device"}
              </button>
            </li>
            <li>
              Gmail:{" "}
              {!status
                ? "…"
                : !status.gmailReady
                  ? "the worker needs the Google client ID and secret (see setup steps)"
                  : status.gmailBroken
                    ? "needs reconnecting"
                    : status.gmailConnected
                      ? "connected"
                      : "not connected yet"}{" "}
              {status?.gmailReady && !status.gmailConnected && (
                <button type="button" className="link-button" onClick={() => void connectGmail()}>
                  Connect Gmail to cloud
                </button>
              )}
            </li>
          </ul>
          {showingCode && (
            <p className="help link-code">
              On your other device, open this app, then ☰ More → 🔔 Reminders, and paste this under "Already set up on another device?". Keep it private: it opens all your saved
              things. <code className="topic">{linkCode(cloud)}</code>{" "}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  void navigator.clipboard?.writeText(linkCode(cloud));
                  setMessage("Link code copied.");
                }}
              >
                Copy
              </button>
            </p>
          )}
          <div className="theme-footer">
            <button type="button" className="small" onClick={() => void sendTest()}>
              Send a cloud test
            </button>
            <button type="button" className="secondary small" onClick={() => void refreshStatus()}>
              Check status
            </button>
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                onChange({ ...cloud, connected: false });
                setMessage("Cloud reminders are off. The app sends email reminders itself again while it's open.");
              }}
            >
              Turn off cloud reminders
            </button>
          </div>
          {status && status.log.length > 0 && (
            <ul className="reminder-log">
              {status.log.slice(0, 3).map((entry) => (
                <li key={`${entry.at}-${entry.title}`}>
                  <span className="reminder-log-time">{formatDateTime(new Date(entry.at), false)}</span> {entry.title}
                  <span className="reminder-log-result"> · {entry.result}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {message && (
        <p className="help" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
