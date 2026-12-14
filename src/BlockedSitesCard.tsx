import { useState } from "react";
import type { FormEvent } from "react";
import type { BlockingSettings } from "./focus/blocking";
import { normalizeSite, siteProblem } from "./focus/blocking";
import ExtensionSetupSteps, { downloadExtension } from "./ExtensionSetupSteps";
import type { ExtensionStatus } from "./focus/extensionStatus";
import { NEWEST_EXTENSION_VERSION } from "./focus/extensionStatus";

interface BlockedSitesCardProps {
  blocking: BlockingSettings;
  onChange: (changes: Partial<Pick<BlockingSettings, "enabled" | "sites">>) => void;
  extension: ExtensionStatus;
}

export default function BlockedSitesCard({ blocking, onChange, extension }: BlockedSitesCardProps) {
  const extensionReady = extension.kind === "current" || extension.kind === "outdated";
  const outdated = extension.kind === "outdated";
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [showSetup, setShowSetup] = useState(false);

  function add(event: FormEvent) {
    event.preventDefault();
    const problem = siteProblem(draft, blocking.sites);
    const site = normalizeSite(draft);
    if (problem || !site) {
      setError(problem ?? "That doesn't look like a website.");
      return;
    }
    onChange({ sites: [...blocking.sites, site] });
    setDraft("");
    setError("");
  }

  return (
    <section className="blocked-card" aria-labelledby="blocked-sites-title">
      <div className="section-header">
        <h2 id="blocked-sites-title">Blocked sites</h2>
        <span className={extension.kind === "current" ? "extension-status connected" : "extension-status"}>
          {extension.kind === "current"
            ? "✓ Extension connected"
            : extension.kind === "outdated"
              ? `⚠ Extension out of date (${extension.version} → ${NEWEST_EXTENSION_VERSION})`
              : "Extension not installed"}
        </span>
      </div>

      <label className="checkbox">
        <input type="checkbox" checked={blocking.enabled} onChange={(event) => onChange({ enabled: event.target.checked })} />
        Block these sites during focus time (breaks are free)
      </label>

      {blocking.sites.length === 0 ? (
        <p className="status">No sites on your list yet.</p>
      ) : (
        <ul className="blocked-sites">
          {blocking.sites.map((site) => (
            <li key={site}>
              {site}
              <button type="button" className="icon-button" onClick={() => onChange({ sites: blocking.sites.filter((s) => s !== site) })} aria-label={`Stop blocking ${site}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="daily-add" onSubmit={add} noValidate>
        <label htmlFor="blocked-site" className="visually-hidden">
          Site to block
        </label>
        <input
          id="blocked-site"
          type="text"
          placeholder="Add a site, e.g. instagram.com"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
          aria-invalid={error !== ""}
        />
        <button type="submit" className="small">
          Add
        </button>
      </form>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <p className="help">You can also edit this list from the extension: click its icon in Edge's toolbar. Both lists stay in sync.</p>

      <div className="extension-actions">
        <button type="button" className={extension.kind === "current" ? "secondary small" : "small"} onClick={downloadExtension}>
          Download blocker extension (.zip)
        </button>
        <button type="button" className="link-button" onClick={() => setShowSetup(!showSetup)} aria-expanded={showSetup || !extensionReady}>
          {showSetup || !extensionReady ? "Setup steps" : "How to install"}
        </button>
      </div>
      {(showSetup || !extensionReady || outdated) && <ExtensionSetupSteps updating={outdated} />}
    </section>
  );
}
