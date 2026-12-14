// The ☰ More button at the top: a small menu with the app's other panels (Guide, Reminders,
// Theme, Layout, Backup), so the header shows only Search and More.

import { useEffect, useRef, useState } from "react";

export interface MoreMenuItem {
  id: string;
  icon: string;
  label: string;
  open: boolean; // whether its panel is showing now
  onSelect: () => void;
}

export default function MoreMenu({ items }: { items: MoreMenuItem[] }) {
  const [showing, setShowing] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  // Closes when you click anywhere else or press Escape.
  useEffect(() => {
    if (!showing) return;
    const closeOutside = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) setShowing(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowing(false);
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showing]);

  return (
    <div className="more-menu" ref={menu}>
      <button type="button" className="theme-button" onClick={() => setShowing(!showing)} aria-expanded={showing} aria-haspopup="menu">
        <span aria-hidden="true">☰</span> More
      </button>
      {showing && (
        <div className="more-menu-list" role="menu">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={item.open ? "more-menu-item open" : "more-menu-item"}
              onClick={() => {
                item.onSelect();
                setShowing(false);
              }}
            >
              <span aria-hidden="true">{item.icon}</span> {item.label}
              {item.open && <span className="more-menu-open"> · open</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
