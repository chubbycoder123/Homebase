// The homework sites the browser extension checks on each Refresh. Turning one off (say, once a
// class ends) stops the extension from opening it and hides its assignments; turning it back on
// brings them back. New websites can be taught here with three clicks, without changing any code.

import { useRef, useState } from "react";
import { formatDateTime } from "./format";
import { isGuest } from "./guest";
import { requestTeach } from "./sites/teachSite";
import type { SiteItem, SiteRecipe, TaughtSite } from "./sites/taughtSites";
import { MAX_OFFSET_DAYS, MAX_SITE_NAME_LENGTH, cleanSiteUrl, newSiteId, readableCount, siteItemsToAssignments, siteProblem, siteSwitchId } from "./sites/taughtSites";

export const CHECKED_SITES = [
  { id: "owl", name: "Cengage OWL", detail: "OWL homework, opened through Canvas." },
  { id: "cs124", name: "CS 124", detail: "Lesson homework from cs124.org/lessons." },
];

interface SitesPanelProps {
  sitesOff: Set<string>;
  onChange: (sitesOff: Set<string>) => void;
  taughtSites: TaughtSite[];
  onAddSite: (site: TaughtSite, items: SiteItem[]) => void;
  onRemoveSite: (site: TaughtSite) => void;
  onClose: () => void;
}

type Teaching =
  | { state: "form" }
  | { state: "waiting"; opened: boolean }
  | { state: "preview"; recipe: SiteRecipe; items: SiteItem[] }
  | { state: "problem"; message: string };

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default function SitesPanel({ sitesOff, onChange, taughtSites, onAddSite, onRemoveSite, onClose }: SitesPanelProps) {
  const [teaching, setTeaching] = useState<Teaching | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [offset, setOffset] = useState("0");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ message: string; undo?: { site: TaughtSite } } | null>(null);
  const guest = isGuest();
  // True while a site is open for teaching, so a quick second click doesn't open it twice.
  const busy = useRef(false);

  function toggle(id: string, on: boolean) {
    const next = new Set(sitesOff);
    if (on) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  function offsetDays(): number {
    const days = Number(offset);
    return Number.isInteger(days) && days >= 0 && days <= MAX_OFFSET_DAYS ? days : -1;
  }

  async function teach() {
    const problem = siteProblem(name, url, taughtSites) ?? (offsetDays() < 0 ? `Enter a whole number of days from 0 to ${MAX_OFFSET_DAYS}.` : null);
    setFormError(problem ?? "");
    if (problem || busy.current) return;
    busy.current = true;
    setTeaching({ state: "waiting", opened: false });
    const answer = await requestTeach(cleanSiteUrl(url) ?? url, () => setTeaching({ state: "waiting", opened: true }));
    busy.current = false;
    if (answer.kind === "taught") setTeaching({ state: "preview", recipe: answer.recipe, items: answer.items });
    else if (answer.kind === "cancelled") setTeaching({ state: "form" });
    else if (answer.kind === "no-extension")
      setTeaching({ state: "problem", message: "This needs the Coursework extension 1.6 or newer in Edge. Get it from the Focus tab → Blocked sites → Download blocker extension, then reload this page." });
    else setTeaching({ state: "problem", message: answer.message });
  }

  function previewSite(recipe: SiteRecipe): TaughtSite {
    return { id: "preview", name: name.trim(), url: cleanSiteUrl(url) ?? url, recipe, dueOffsetDays: Math.max(offsetDays(), 0) };
  }

  function save(recipe: SiteRecipe, items: SiteItem[]) {
    const site = { ...previewSite(recipe), id: newSiteId() };
    onAddSite(site, items);
    setNotice({ message: `Added ${site.name}. Its assignments are on the Assignments tab, and it's checked on every Refresh.` });
    setTeaching(null);
    setName("");
    setUrl("");
    setOffset("0");
  }

  function remove(site: TaughtSite) {
    onRemoveSite(site);
    setNotice({ message: `Removed ${site.name} and its assignments.`, undo: { site } });
  }

  const now = new Date();

  return (
    <section className="theme-editor sites-panel" aria-labelledby="sites-title">
      <div className="section-header">
        <h2 id="sites-title">Sites</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">
        The Coursework extension checks these sites for homework every time you click Refresh on Assignments. Turn one off when you no longer need it: the
        extension stops opening it, and its assignments are hidden until you turn it back on. Canvas is always checked.
      </p>
      <ul className="sites-list">
        {CHECKED_SITES.map((site) => {
          const on = !sitesOff.has(site.id);
          return (
            <li key={site.id}>
              <label>
                <input type="checkbox" checked={on} onChange={(event) => toggle(site.id, event.target.checked)} />
                <span>
                  <strong>{site.name}</strong> <span className="help">{on ? site.detail : "Off: not checked, and its assignments are hidden."}</span>
                </span>
              </label>
            </li>
          );
        })}
        {taughtSites.map((site) => {
          const id = siteSwitchId(site);
          const on = !sitesOff.has(id);
          const due = site.dueOffsetDays === 0 ? "due on the date shown" : `due ${site.dueOffsetDays} day${site.dueOffsetDays === 1 ? "" : "s"} after the date shown`;
          return (
            <li key={site.id} className="taught-site">
              <label>
                <input type="checkbox" checked={on} onChange={(event) => toggle(id, event.target.checked)} />
                <span>
                  <strong>{site.name}</strong> <span className="help">{on ? `Taught website: ${hostOf(site.url)}, ${due}.` : "Off: not checked, and its assignments are hidden."}</span>
                </span>
              </label>
              <button type="button" className="link-button" onClick={() => remove(site)} aria-label={`Remove ${site.name}`}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>

      {notice && (
        <div className="notice" role="status">
          <span>{notice.message}</span>
          {notice.undo && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                if (notice.undo) onAddSite(notice.undo.site, []);
                setNotice({ message: `${notice.undo?.site.name} is back; its assignments return on the next Refresh.` });
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      <h3 className="sites-add-title">Add a website</h3>
      {guest ? (
        <p className="help">Teaching websites uses the Coursework extension, which is off in guest mode.</p>
      ) : teaching === null ? (
        <>
          <p className="help">For a new class whose homework is on its own website. You'll click one assignment there, and the app finds the rest. You need to be signed in to that site in Edge.</p>
          <button type="button" onClick={() => setTeaching({ state: "form" })}>
            + Add a website
          </button>
        </>
      ) : teaching.state === "form" || teaching.state === "problem" ? (
        <form
          className="setup sites-add-form"
          onSubmit={(event) => {
            event.preventDefault();
            void teach();
          }}
          noValidate
        >
          <label>
            Name
            <input value={name} maxLength={MAX_SITE_NAME_LENGTH} onChange={(event) => setName(event.target.value)} placeholder="e.g. PHYS 211" />
          </label>
          <label>
            Address of the page that lists your assignments
            <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" />
          </label>
          <label>
            Due how many days after the date the site shows? (0 means on that day)
            <input type="number" min={0} max={MAX_OFFSET_DAYS} value={offset} onChange={(event) => setOffset(event.target.value)} />
          </label>
          {(formError || teaching.state === "problem") && (
            <p className="field-error" role="alert">
              {formError || (teaching.state === "problem" ? teaching.message : "")}
            </p>
          )}
          <p className="help">Next, the site opens in a new tab with a bar at the top. Click the assignment's name, its due date, and what shows it's done.</p>
          <div className="button-row">
            <button type="submit">Open the site and teach it</button>
            <button type="button" className="secondary" onClick={() => setTeaching(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : teaching.state === "waiting" ? (
        <p className="status" role="status">
          {teaching.opened ? "The site is open in a new tab. Follow the bar at the top, then click Finish there." : "Opening the site…"}
        </p>
      ) : (
        <SitePreview site={previewSite(teaching.recipe)} items={teaching.items} now={now} onSave={() => save(teaching.recipe, teaching.items)} onRetry={() => void teach()} onCancel={() => setTeaching(null)} />
      )}
    </section>
  );
}

function SitePreview({ site, items, now, onSave, onRetry, onCancel }: { site: TaughtSite; items: SiteItem[]; now: Date; onSave: () => void; onRetry: () => void; onCancel: () => void }) {
  const readable = readableCount(items, now);
  const rows = siteItemsToAssignments(site, items, now);
  const done = items.filter((item) => item.done).length;
  return (
    <div className="sites-preview" role="status">
      <p>
        <strong>
          Found {items.length} item{items.length === 1 ? "" : "s"} on {site.name}
        </strong>
        {site.recipe.done ? `, ${done} done` : ""}.{" "}
        {readable < items.length && `${items.length - readable} without a date the app could read will be left out.`}
      </p>
      {rows.length === 0 ? (
        <p className="field-error" role="alert">
          The app couldn't read any of the due dates. Click Teach again and, for step 2, click right on the date.
        </p>
      ) : (
        <>
          <p className="help">The first few, as they'll show on Assignments:</p>
          <ul className="sites-preview-list">
            {rows.slice(0, 3).map((row) => (
              <li key={row.id}>
                {row.title} — due {formatDateTime(row.due, row.allDay)}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="button-row">
        <button type="button" onClick={onSave} disabled={rows.length === 0}>
          Save site
        </button>
        <button type="button" className="secondary" onClick={onRetry}>
          Teach again
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
