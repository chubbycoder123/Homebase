import { useEffect, useRef } from "react";
import type { TabId, TabLayout } from "./layout/tabs";
import { TAB_ICONS, tabName, visibleTabs } from "./layout/tabs";

interface TabBarProps {
  layout: TabLayout;
  active: TabId;
  onSelect: (tab: TabId) => void;
  orientation: "horizontal" | "vertical" | "bottom";
}

// The row (or column) of tabs, in the user's order, names, and label style.
export default function TabBar({ layout, active, onSelect, orientation }: TabBarProps) {
  // Every placement follows the Tab labels setting the same way.
  const showIcon = layout.labelStyle !== "text";
  const showName = layout.labelStyle !== "icon";
  const bar = useRef<HTMLElement>(null);
  // On a phone the tab row is wider than the screen; it slides so the open tab is in view, even when
  // it was opened from a shortcut or a link (fresh-eyes test, 2026-11-13). The page itself doesn't move.
  useEffect(() => {
    const nav = bar.current;
    const tab = nav?.querySelector<HTMLElement>(".tab.active");
    if (!nav || !tab || nav.scrollWidth <= nav.clientWidth) return;
    const navBox = nav.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left < navBox.left) nav.scrollLeft -= navBox.left - tabBox.left + 16;
    else if (tabBox.right > navBox.right) nav.scrollLeft += tabBox.right - navBox.right + 16;
  }, [active]);
  return (
    <nav ref={bar} className={`tabs tabs-${orientation} labels-${layout.labelStyle}`} role="tablist" aria-orientation={orientation === "vertical" ? "vertical" : "horizontal"}>
      {visibleTabs(layout).map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          className={active === id ? "tab active" : "tab"}
          onClick={() => onSelect(id)}
          title={showName ? undefined : tabName(layout, id)}
        >
          {showIcon && (
            <span className="tab-icon" aria-hidden="true">
              {TAB_ICONS[id]}
            </span>
          )}
          <span className={showName ? "tab-name" : "visually-hidden"}>{tabName(layout, id)}</span>
        </button>
      ))}
    </nav>
  );
}
