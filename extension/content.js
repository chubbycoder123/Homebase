// Runs on the Homebase page (on the laptop or online): passes focus updates to the extension, keeps the block
// list in the app and in the extension's pop-up in sync (the newest change wins), and asks the
// extension for your Canvas grades and which Canvas, OWL, CS 124, and taught-website assignments are done, and teaches it new
// websites.

const APP_SOURCE = "coursework-focus";
const EXTENSION_SOURCE = "coursework-extension";
const SITE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

function post(message) {
  window.postMessage({ source: EXTENSION_SOURCE, ...message }, window.location.origin);
}

async function announce() {
  const { blockList } = await chrome.storage.local.get("blockList");
  // The version lets the app say when a newer extension is out (1.8.0+).
  post({ type: "ready", version: chrome.runtime.getManifest().version, sites: blockList?.sites ?? null, updatedAt: blockList?.updatedAt ?? 0 });
}

function cleanSites(sites) {
  return Array.isArray(sites) ? sites.filter((site) => typeof site === "string" && SITE.test(site)).slice(0, 50) : [];
}

window.addEventListener("message", (event) => {
  // Only messages from this page itself.
  if (event.source !== window || event.origin !== window.location.origin || event.data?.source !== APP_SOURCE) {
    return;
  }
  const data = event.data;
  if (data.type === "ping") {
    void announce();
    chrome.runtime.sendMessage({ type: "check-for-update" }).catch(() => {});
  } else if (data.type === "focus") {
    chrome.runtime.sendMessage({ type: "focus", active: Boolean(data.active), endsAt: Number(data.endsAt) || 0, sites: cleanSites(data.sites) });
  } else if (data.type === "sites") {
    void chrome.storage.local.set({ blockList: { sites: cleanSites(data.sites), updatedAt: Number(data.updatedAt) || Date.now() } });
  } else if (data.type === "check-submissions" && typeof data.requestId === "string") {
    // Says it's on it right away, so the app knows the extension is new enough.
    post({ type: "submissions-checking", requestId: data.requestId });
    chrome.runtime
      .sendMessage({ type: "check-submissions", skip: Array.isArray(data.skip) ? data.skip.filter((site) => typeof site === "string") : [], sites: data.taughtSites })
      .then((answer) =>
        post({ type: "submissions", requestId: data.requestId, submitted: answer?.submitted, error: answer?.error, owlAssignments: answer?.owlAssignments, owlError: answer?.owlError, cs124Homework: answer?.cs124Homework, cs124Error: answer?.cs124Error, siteResults: answer?.siteResults }),
      )
      .catch(() => post({ type: "submissions", requestId: data.requestId, error: "The extension didn't answer. Try reloading it in edge://extensions." }));
  } else if (data.type === "check-grades" && typeof data.requestId === "string") {
    post({ type: "grades-checking", requestId: data.requestId });
    chrome.runtime
      .sendMessage({ type: "check-grades" })
      .then((answer) => post({ type: "grades", requestId: data.requestId, grades: answer?.grades, error: answer?.error }))
      .catch(() => post({ type: "grades", requestId: data.requestId, error: "The extension didn't answer. Try reloading it in edge://extensions." }));
  } else if (data.type === "teach-site" && typeof data.requestId === "string" && typeof data.url === "string") {
    // Says it's on it right away, then opens the site with the picker bar; what you teach it arrives
    // later through storage (below).
    post({ type: "teach-opening", requestId: data.requestId });
    chrome.runtime
      .sendMessage({ type: "teach-site", requestId: data.requestId, url: data.url })
      .then((answer) => post({ type: "teach-started", requestId: data.requestId, error: answer?.error }))
      .catch(() => post({ type: "teach-started", requestId: data.requestId, error: "The extension didn't answer. Try reloading it in edge://extensions." }));
  }
});

// Edits made in the pop-up show up in the app right away.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.blockList?.newValue) {
    post({ type: "sites-changed", sites: changes.blockList.newValue.sites, updatedAt: changes.blockList.newValue.updatedAt });
  }
  // A website you finished (or cancelled) teaching in its own tab.
  if (area === "local" && changes.taughtSite?.newValue) {
    const { requestId, cancelled, recipe, items } = changes.taughtSite.newValue;
    post({ type: "site-taught", requestId, cancelled, recipe, items });
  }
});

void announce();
