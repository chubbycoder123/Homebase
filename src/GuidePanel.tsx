import { useContext, useState } from "react";
import type { Feature } from "./guide/features";
import { FEATURES, GUIDE_AREAS, isNew, searchFeatures } from "./guide/features";
import { hidingItem, SimplifyContext } from "./layout/simplify";
import type { TabLayout } from "./layout/tabs";

interface GuidePanelProps {
  layout: TabLayout;
  onGoTo: (feature: Feature) => void;
  // Turns a switch in 🧹 Simplify back on.
  onShowAgain: (simplifyId: string) => void;
  onClose: () => void;
}

// Every feature in the app, grouped by where it lives, with a way to jump to each one.
export default function GuidePanel({ layout, onGoTo, onShowAgain, onClose }: GuidePanelProps) {
  const simplifyHidden = useContext(SimplifyContext);
  const [query, setQuery] = useState("");
  const now = new Date();
  const found = searchFeatures(FEATURES, query);
  const newCount = FEATURES.filter((feature) => isNew(feature, now)).length;
  // Tabs keep the names the user gave them in Layout.
  const areaLabel = (id: string, label: string) => (id in layout.names ? `${layout.names[id as keyof TabLayout["names"]]} tab` : label);

  return (
    <section className="theme-editor guide-panel" aria-labelledby="guide-title">
      <div className="section-header">
        <h2 id="guide-title">Guide</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">
        Everything the app can do and where to find it. {newCount > 0 && `${newCount} feature${newCount === 1 ? " is" : "s are"} new this week.`}
      </p>
      <label htmlFor="guide-search" className="visually-hidden">
        Search features
      </label>
      <input id="guide-search" type="search" placeholder="Search features, e.g. snooze or reminders" value={query} onChange={(event) => setQuery(event.target.value)} />

      {found.length === 0 && <p className="status">No features match “{query}”.</p>}
      {GUIDE_AREAS.map(({ id, label }) => {
        const features = found.filter((feature) => feature.area === id);
        if (features.length === 0) return null;
        const hidden = id !== "header" && layout.hidden.includes(id);
        return (
          <div key={id} className="guide-area">
            <h3>
              {areaLabel(id, label)}
              {hidden && <span className="guide-hidden"> (hidden in Layout)</span>}
            </h3>
            <ul className="guide-list">
              {features.map((feature) => {
                const hiddenBy = hidingItem(feature.id, simplifyHidden);
                return (
                <li key={feature.id}>
                  <div className="guide-feature-name">
                    {feature.name}
                    {isNew(feature, now) && <span className="guide-new">New</span>}
                    {hiddenBy && <span className="guide-hidden"> (hidden in 🧹 Simplify)</span>}
                  </div>
                  <p className="guide-does">{feature.does}</p>
                  <p className="guide-where">
                    <span aria-hidden="true">📍 </span>
                    {feature.where}
                  </p>
                  {hiddenBy ? (
                    <button type="button" className="secondary small" onClick={() => onShowAgain(hiddenBy.id)} aria-label={`Show “${feature.name}” again`}>
                      Show it again
                    </button>
                  ) : (
                    feature.goTo &&
                    !(feature.goTo.tab && layout.hidden.includes(feature.goTo.tab)) && (
                      <button type="button" className="secondary small" onClick={() => onGoTo(feature)}>
                        Go there
                      </button>
                    )
                  )}
                </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
