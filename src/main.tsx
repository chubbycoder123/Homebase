import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import SyncedApp from "./sync/SyncedApp";
import { startHealthWatch } from "./health/store";
import { selfCheckOncePerDay } from "./health/selfCheck";
import "./styles.css";

// Notes slow clicks and unexpected errors in ☰ More → 🩺 Health, and checks saved data the first time
// the app opens each day (also when it comes back on screen on a new day).
startHealthWatch();
selfCheckOncePerDay();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") selfCheckOncePerDay();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SyncedApp />
  </StrictMode>,
);
