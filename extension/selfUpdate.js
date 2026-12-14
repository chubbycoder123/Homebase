// Keeps the extension up to date when it's loaded from a folder that gets updated (Ryan loads it
// from the project's own extension/ folder, 2026-11-13). Edge only updates store extensions by
// itself, but an unpacked extension's files are read from its folder, so if manifest.json there has
// a newer version than the one running, reloading picks up the new files. A downloaded copy never
// changes, so for everyone else this does nothing.

export const UPDATE_ALARM = "check-for-update";
export const CHECK_EVERY_MINUTES = 5;
const APP_PAGES = ["http://localhost:5173/*", "https://coursework-dashboard.coursework.workers.dev/*"];

// True when version a is newer than b ("1.10.0" is newer than "1.9.2").
export function isNewer(a, b) {
  const partsA = String(a).split(".").map(Number);
  const partsB = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const difference = (partsA[i] || 0) - (partsB[i] || 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

// Reloads the extension if its folder has a newer version. Returns whether it did.
export async function updateIfNewer() {
  const running = chrome.runtime.getManifest().version;
  let onDisk;
  try {
    const response = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
    onDisk = (await response.json()).version;
  } catch {
    return false;
  }
  if (typeof onDisk !== "string" || !isNewer(onDisk, running)) return false;
  chrome.runtime.reload();
  return true;
}

// After an update, open Homebase tabs are reloaded so they talk to the new extension (the old
// helper script in them is cut off).
export async function reloadAppTabs() {
  const tabs = await chrome.tabs.query({ url: APP_PAGES });
  await Promise.all(tabs.map((tab) => chrome.tabs.reload(tab.id).catch(() => {})));
}
