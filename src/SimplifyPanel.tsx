import { useEffect, useState } from "react";
import type { SimplifyArea } from "./layout/simplify";
import { ESSENTIALS, SIMPLIFY_ITEMS } from "./layout/simplify";
import type { TabLayout } from "./layout/tabs";
import { setHidden, TAB_ICONS, TAB_IDS, tabName, visibleTabs } from "./layout/tabs";

interface SimplifyPanelProps {
  hidden: string[];
  onChange: (next: string[]) => void;
  layout: TabLayout;
  onLayoutChange: (next: TabLayout) => void;
  // A switch to scroll to and highlight (from the Guide or Search), changing each time it's asked.
  focus: { count: number; id: string };
  onClose: () => void;
}

const AREAS: SimplifyArea[] = [...TAB_IDS, "header"];

// What to put back when Undo is clicked after Essentials or Show everything.
type Undo = { message: string; hidden: string[]; hiddenTabs: TabLayout["hidden"] };

export default function SimplifyPanel({ hidden, onChange, layout, onLayoutChange, focus, onClose }: SimplifyPanelProps) {
  const [undo, setUndo] = useState<Undo | null>(null);

  useEffect(() => {
    if (focus.count === 0) return;
    const row = document.getElementById(`simplify-${focus.id}`);
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.remove("search-flash");
    void row.offsetWidth; // restarts the highlight if it's already showing
    row.classList.add("search-flash");
  }, [focus]);

  function toggle(id: string, show: boolean) {
    setUndo(null);
    onChange(show ? hidden.filter((other) => other !== id) : [...hidden, id]);
  }

  function apply(nextHidden: string[], hiddenTabs: TabLayout["hidden"], message: string) {
    setUndo({ message, hidden, hiddenTabs: layout.hidden });
    onChange(nextHidden);
    onLayoutChange({ ...layout, hidden: hiddenTabs });
  }

  function undoLast() {
    if (!undo) return;
    onChange(undo.hidden);
    onLayoutChange({ ...layout, hidden: undo.hiddenTabs });
    setUndo(null);
  }

  const everythingShown = hidden.length === 0 && layout.hidden.length === 0;
  const onlyVisibleTab = (tab: TabLayout["hidden"][number]) => visibleTabs(layout).length === 1 && !layout.hidden.includes(tab);

  return (
    <section className="theme-editor simplify-panel" aria-labelledby="simplify-title">
      <div className="section-header">
        <h2 id="simplify-title">Simplify</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">
        Turn off what you don't use and it leaves the screen. Nothing is deleted: turn it back on and it's all still there. The 📖 Guide still lists hidden
        features, marked hidden.
      </p>
      <div className="button-row">
        <button type="button" className="secondary small" onClick={() => apply(ESSENTIALS.hidden, ESSENTIALS.hiddenTabs, "Showing just the essentials: assignments, daily tasks, email, and the timer.")}>
          Essentials only
        </button>
        <button type="button" className="secondary small" onClick={() => apply([], [], "Everything is showing again.")} disabled={everythingShown}>
          Show everything
        </button>
      </div>
      {undo && (
        <p className="notice" role="status">
          <span>{undo.message}</span>
          <button type="button" className="link-button" onClick={undoLast}>
            Undo
          </button>
        </p>
      )}
      {AREAS.map((area) => {
        const tabHidden = area !== "header" && layout.hidden.includes(area);
        return (
          <fieldset key={area} className="simplify-group">
            <legend>{area === "header" ? "Top of the page and ☰ More" : `${TAB_ICONS[area]} ${tabName(layout, area)} tab`}</legend>
            {area !== "header" && (
              <label className="checkbox simplify-tab">
                <input
                  type="checkbox"
                  checked={!tabHidden}
                  disabled={onlyVisibleTab(area)}
                  onChange={(event) => {
                    setUndo(null);
                    onLayoutChange(setHidden(layout, area, !event.target.checked));
                  }}
                />
                <span>
                  The whole {tabName(layout, area)} tab{onlyVisibleTab(area) && <span className="help"> (the only tab showing, so it stays)</span>}
                </span>
              </label>
            )}
            <ul className="simplify-list">
              {SIMPLIFY_ITEMS.filter((item) => item.area === area).map((item) => (
                <li key={item.id} id={`simplify-${item.id}`}>
                  <label className="checkbox">
                    <input type="checkbox" checked={!hidden.includes(item.id)} disabled={tabHidden} onChange={(event) => toggle(item.id, event.target.checked)} />
                    <span>{item.label}</span>
                  </label>
                </li>
              ))}
            </ul>
            {tabHidden && <p className="help">This tab is hidden, so everything on it is too.</p>}
          </fieldset>
        );
      })}
    </section>
  );
}
