import { useCallback, useRef, useState } from "react";
import App from "../App";
import type { ThemeTab } from "../theme/theme";
import { useDataSync } from "./useDataSync";

// The app, kept in step with the other device: when its changes arrive, every screen reloads its
// saved data (a fresh App), on the same tab and at the same scroll position.
export default function SyncedApp() {
  const [generation, setGeneration] = useState(0);
  const tab = useRef<ThemeTab | undefined>(undefined);
  const reload = useCallback(() => {
    const scrolled = window.scrollY;
    setGeneration((current) => current + 1);
    requestAnimationFrame(() => window.scrollTo(0, scrolled));
  }, []);
  const rememberTab = useCallback((next: ThemeTab) => {
    tab.current = next;
  }, []);
  useDataSync(reload);
  return <App key={generation} initialTab={tab.current} onTabChange={rememberTab} />;
}
