// The bar at the top of the app that says to get the Coursework extension, or to update it
// (2026-11-13, Ryan's request). Only on a computer in Edge or Chrome, never for a guest. "Not now"
// hides it until a newer extension comes out.

import { useState } from "react";
import ExtensionSetupSteps, { downloadExtension } from "./ExtensionSetupSteps";
import { loadDismissedNotice, NEWEST_EXTENSION_VERSION, noticeKey, saveDismissedNotice, useExtensionStatus } from "./focus/extensionStatus";

export default function ExtensionNotice() {
  const status = useExtensionStatus();
  const [dismissed, setDismissed] = useState(loadDismissedNotice);
  const [showingSteps, setShowingSteps] = useState(false);
  if (status.kind !== "missing" && status.kind !== "outdated") return null;
  const key = noticeKey(status);
  if (key === dismissed) return null;

  function notNow() {
    saveDismissedNotice(key);
    setDismissed(key);
  }

  return (
    <div className="notice extension-notice" role="status" aria-label="Extension">
      <span>
        {status.kind === "missing" ? (
          <>
            <strong>Get the Coursework extension</strong> for site blocking during Focus and automatic check-offs from Canvas, OWL, and CS 124.
          </>
        ) : (
          <>
            <strong>Your extension is out of date</strong> ({status.version} → {NEWEST_EXTENSION_VERSION}). Update it to get the newest fixes and features.
          </>
        )}
      </span>
      <span className="button-row">
        <button type="button" className="small" onClick={downloadExtension}>
          Download extension
        </button>
        <button type="button" className="secondary small" onClick={() => setShowingSteps(!showingSteps)} aria-expanded={showingSteps}>
          Setup steps
        </button>
        <button type="button" className="secondary small" onClick={notNow}>
          Not now
        </button>
      </span>
      {showingSteps && <ExtensionSetupSteps updating={status.kind === "outdated"} />}
    </div>
  );
}
