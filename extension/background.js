import { CanvasError, fetchSubmitted } from "./canvas.js";
import { fetchGrades } from "./grades.js";
import { Cs124Error, fetchCs124Homework } from "./cs124.js";
import { OwlError, fetchOwlAssignments } from "./owl.js";
import { SiteError, readSites, startTeaching } from "./sites.js";
import { CHECK_EVERY_MINUTES, UPDATE_ALARM, reloadAppTabs, updateIfNewer } from "./selfUpdate.js";

// Blocks the chosen sites while focus time is running, using the browser's built-in request
// rules. Blocked pages are sent to blocked.html, which shows the time left.

const UNBLOCK_ALARM = "unblock";
const SITE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

async function clearRules() {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing.map((rule) => rule.id) });
}

async function unblock() {
  await clearRules();
  await chrome.alarms.clear(UNBLOCK_ALARM);
  await chrome.storage.local.set({ focus: { active: false, endsAt: 0, sites: [] } });
}

async function block(sites, endsAt) {
  const domains = sites.filter((site) => typeof site === "string" && SITE.test(site));
  await clearRules();
  if (domains.length === 0 || endsAt <= Date.now()) {
    await unblock();
    return;
  }
  // Matches the blocked sites and their subdomains, keeping the address so the blocked page can
  // link back to it once focus time is over.
  const escaped = domains.map((domain) => domain.replace(/[.-]/g, (character) => `\\${character}`));
  await chrome.declarativeNetRequest.updateDynamicRules({
    addRules: [
      {
        id: 1,
        priority: 1,
        action: { type: "redirect", redirect: { regexSubstitution: `${chrome.runtime.getURL("blocked.html")}?from=\\0` } },
        condition: { regexFilter: `^https?://([a-z0-9-]+\\.)*(${escaped.join("|")})([:/?#].*)?$`, resourceTypes: ["main_frame"] },
      },
    ],
  });
  await chrome.storage.local.set({ focus: { active: true, endsAt, sites: domains } });
  // Unblocks on time even if the app is closed in the middle of a session.
  await chrome.alarms.create(UNBLOCK_ALARM, { when: endsAt });

  // Tabs already open on a blocked site get blocked too.
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    try {
      const host = new URL(tab.url ?? "").hostname.replace(/^www\./, "");
      if (domains.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
        await chrome.tabs.update(tab.id, { url: `${chrome.runtime.getURL("blocked.html")}?from=${encodeURIComponent(tab.url)}` });
      }
    } catch {
      // Tabs without a normal web address (like the new tab page) are skipped.
    }
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "focus") {
    void (message.active ? block(message.sites, message.endsAt) : unblock());
  } else if (message?.type === "check-submissions") {
    // Asks Canvas, OWL, and cs124.org with the browser's sign-ins and answers when all are done (true keeps
    // the reply open). A problem with OWL or cs124.org is reported on its own, so Canvas still works.
    const canvas = fetchSubmitted()
      .then((submitted) => ({ submitted }))
      .catch((error) => ({ error: error instanceof CanvasError ? error.message : "Couldn't reach Canvas. Check your internet connection." }));
    // Sites turned off in the app (🌐 Sites) aren't opened at all.
    const skip = Array.isArray(message.skip) ? message.skip : [];
    const owl = skip.includes("owl")
      ? Promise.resolve({})
      : fetchOwlAssignments()
          .then((owlAssignments) => ({ owlAssignments }))
          .catch((error) => ({ owlError: error instanceof OwlError || error instanceof CanvasError ? error.message : "Couldn't reach OWL. Check your internet connection." }));
    const cs124 = skip.includes("cs124")
      ? Promise.resolve({})
      : fetchCs124Homework()
          .then((cs124Homework) => ({ cs124Homework }))
          .catch((error) => ({ cs124Error: error instanceof Cs124Error ? error.message : "Couldn't reach cs124.org. Check your internet connection." }));
    // Websites taught in 🌐 Sites → Add a website (the app only sends the ones turned on).
    const taught = readSites(message.sites).then((siteResults) => ({ siteResults }));
    void Promise.all([canvas, owl, cs124, taught]).then((answers) => sendResponse(Object.assign({}, ...answers)));
    return true;
  } else if (message?.type === "check-grades") {
    // Your grades in each current class, read with the browser's Canvas sign-in (grades.js).
    fetchGrades()
      .then((grades) => sendResponse({ grades }))
      .catch((error) => sendResponse({ error: error instanceof CanvasError ? error.message : "Couldn't reach Canvas. Check your internet connection." }));
    return true;
  } else if (message?.type === "teach-site") {
    // Opens the site with the picker bar; the answer comes later, when you click Finish or Cancel.
    startTeaching(message.url)
      .then(async (tabId) => {
        const { teaching } = await chrome.storage.local.get("teaching");
        await chrome.storage.local.set({ teaching: { ...teaching, [tabId]: { requestId: message.requestId, appTabId: sender.tab?.id ?? null } } });
        sendResponse({ started: true });
      })
      .catch((error) => sendResponse({ error: error instanceof SiteError ? error.message : "Couldn't open that site." }));
    return true;
  } else if (message?.type === "check-for-update") {
    // Homebase just opened: a good moment to pick up a newer version (selfUpdate.js).
    void updateIfNewer();
  } else if (message?.type === "site-taught" && sender.tab?.id !== undefined) {
    // From the picker bar. Saved where the app's tab hears about it, then back to the app.
    void finishTeaching(sender.tab.id, message);
  }
  return false;
});

async function finishTeaching(tabId, message) {
  const { teaching } = await chrome.storage.local.get("teaching");
  const request = teaching?.[tabId];
  if (!request) return;
  const rest = { ...teaching };
  delete rest[tabId];
  await chrome.storage.local.set({
    teaching: rest,
    taughtSite: { requestId: request.requestId, cancelled: message.cancelled === true, recipe: message.recipe ?? null, items: Array.isArray(message.items) ? message.items : [], at: Date.now() },
  });
  await chrome.tabs.remove(tabId).catch(() => {});
  if (request.appTabId !== null) await chrome.tabs.update(request.appTabId, { active: true }).catch(() => {});
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === UNBLOCK_ALARM) {
    void unblock();
  } else if (alarm.name === UPDATE_ALARM) {
    void updateIfNewer();
  }
});

// Sites added or removed during a focus session (in the pop-up or the app) take effect right away.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.blockList?.newValue) return;
  const { focus } = await chrome.storage.local.get("focus");
  if (focus?.active && focus.endsAt > Date.now()) {
    await block(changes.blockList.newValue.sites, focus.endsAt);
  }
});

// Checks for a newer version in the extension's folder every few minutes (selfUpdate.js).
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await chrome.alarms.create(UPDATE_ALARM, { periodInMinutes: CHECK_EVERY_MINUTES });
  if (reason !== "update") return;
  // Just updated: a focus session that was running keeps blocking until it ends, and open
  // Homebase tabs reconnect.
  const { focus } = await chrome.storage.local.get("focus");
  await (focus?.active && focus.endsAt > Date.now() ? block(focus.sites, focus.endsAt) : unblock());
  await reloadAppTabs();
});

// If the browser was closed during a session that has since ended, unblock on startup.
chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create(UPDATE_ALARM, { periodInMinutes: CHECK_EVERY_MINUTES });
  const { focus } = await chrome.storage.local.get("focus");
  if (!focus?.active || focus.endsAt <= Date.now()) {
    await unblock();
  }
});
