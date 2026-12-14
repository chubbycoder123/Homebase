import type { Density, LabelStyle, Placement, SectionId, TabId, TabLayout } from "./layout/tabs";
import {
  DEFAULT_LAYOUT,
  DEFAULT_TAB_NAMES,
  DENSITIES,
  LABEL_STYLES,
  MAX_TAB_NAME_LENGTH,
  moveSection,
  moveTab,
  PLACEMENTS,
  renameTab,
  setHidden,
  TAB_ICONS,
  TAB_IDS,
  TAB_SECTIONS,
  tabName,
  visibleTabs,
} from "./layout/tabs";
import ReorderList from "./ReorderList";

interface LayoutPanelProps {
  layout: TabLayout;
  onChange: (layout: TabLayout) => void;
  onClose: () => void;
}

function sectionLabel(tab: TabId, id: string): string {
  return TAB_SECTIONS[tab].find((section) => section.id === id)?.label ?? id;
}

export default function LayoutPanel({ layout, onChange, onClose }: LayoutPanelProps) {
  const onlyOneVisible = visibleTabs(layout).length === 1;

  return (
    <section className="theme-editor layout-panel" aria-labelledby="layout-title">
      <div className="section-header">
        <h2 id="layout-title">Tab layout</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>

      <h3>Tabs</h3>
      <p className="help">Drag ⠿ to reorder (or use the arrows), rename a tab by typing over its name, and uncheck tabs you don't use.</p>
      <ReorderList
        items={layout.order}
        keyOf={(id) => id}
        nameOf={(id) => tabName(layout, id)}
        onMove={(id, toIndex) => onChange(moveTab(layout, id, toIndex))}
        className="tab-rows"
        itemClassName={(id) => (layout.hidden.includes(id) ? "hidden-tab" : "")}
        renderItem={(id) => {
          const hidden = layout.hidden.includes(id);
          return (
            <>
              <span className="tab-row-icon" aria-hidden="true">
                {TAB_ICONS[id]}
              </span>
              <input
                type="text"
                className="tab-row-name"
                value={layout.names[id] ?? ""}
                placeholder={DEFAULT_TAB_NAMES[id]}
                maxLength={MAX_TAB_NAME_LENGTH}
                aria-label={`Name for the ${DEFAULT_TAB_NAMES[id]} tab`}
                onChange={(event) => onChange(renameTab(layout, id, event.target.value))}
              />
              <label className="checkbox tab-row-show" title={!hidden && onlyOneVisible ? "At least one tab has to stay visible" : undefined}>
                <input
                  type="checkbox"
                  checked={!hidden}
                  disabled={!hidden && onlyOneVisible}
                  aria-label={`Show the ${DEFAULT_TAB_NAMES[id]} tab`}
                  onChange={(event) => onChange(setHidden(layout, id, !event.target.checked))}
                />
                Show
              </label>
            </>
          );
        }}
      />

      <h3>Sections inside each tab</h3>
      <p className="help">Drag the parts of a tab into the order you want them, top to bottom.</p>
      <div className="section-orders">
        {TAB_IDS.map((tab) => (
          <div key={tab} className="section-order">
            <h4>
              <span aria-hidden="true">{TAB_ICONS[tab]}</span> {tabName(layout, tab)}
            </h4>
            <ReorderList
              items={layout.sections[tab] as string[]}
              keyOf={(id) => id}
              nameOf={(id) => sectionLabel(tab, id)}
              onMove={(id, toIndex) => onChange(moveSection(layout, tab, id as SectionId<typeof tab>, toIndex))}
              className="section-rows"
              renderItem={(id) => <span>{sectionLabel(tab, id)}</span>}
            />
          </div>
        ))}
      </div>

      <h3>Tab bar position</h3>
      <div className="presets" role="radiogroup" aria-label="Tab bar position">
        {PLACEMENTS.map(({ id, label }) => (
          <button key={id} type="button" role="radio" aria-checked={layout.placement === id} className={layout.placement === id ? "small" : "secondary small"} onClick={() => onChange({ ...layout, placement: id as Placement })}>
            {label}
          </button>
        ))}
      </div>
      {(layout.placement === "left" || layout.placement === "right") && <p className="help">On narrow screens like phones, the side bar moves to the top so the page has room.</p>}

      <h3>Tab labels</h3>
      <div className="presets" role="radiogroup" aria-label="Tab labels">
        {LABEL_STYLES.map(({ id, label }) => (
          <button key={id} type="button" role="radio" aria-checked={layout.labelStyle === id} className={layout.labelStyle === id ? "small" : "secondary small"} onClick={() => onChange({ ...layout, labelStyle: id as LabelStyle })}>
            {label}
          </button>
        ))}
      </div>

      <h3>Density</h3>
      <div className="presets" role="radiogroup" aria-label="Density">
        {DENSITIES.map(({ id, label }) => (
          <button key={id} type="button" role="radio" aria-checked={layout.density === id} className={layout.density === id ? "small" : "secondary small"} onClick={() => onChange({ ...layout, density: id as Density })}>
            {label}
          </button>
        ))}
      </div>
      <p className="help">Compact tightens the spacing in lists on every tab so more fits on the screen.</p>

      <h3>Start-up tab</h3>
      <label className="visually-hidden" htmlFor="start-tab">
        Tab to open when the app starts
      </label>
      <select id="start-tab" className="start-tab" value={layout.startTab} onChange={(event) => onChange({ ...layout, startTab: event.target.value as TabLayout["startTab"] })}>
        <option value="last">The tab I used last</option>
        {visibleTabs(layout).map((id) => (
          <option key={id} value={id}>
            {tabName(layout, id)}
          </option>
        ))}
      </select>

      <div className="theme-footer">
        <button type="button" className="secondary small" onClick={() => onChange({ ...DEFAULT_LAYOUT, lastTab: layout.lastTab })}>
          Reset tab layout
        </button>
      </div>
    </section>
  );
}
