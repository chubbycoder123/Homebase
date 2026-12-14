// Websites you taught the app in 🌐 Sites → Add a website. Teaching opens the site in a tab with the
// picker bar (picker.js); each Refresh then opens every taught site in a background tab for a moment
// and reads its assignments with the saved recipe (recipe.js).

// How long a site gets to load before giving up, and how often to keep Edge's background script
// awake while waiting (see owl.js).
const OPEN_WAIT_MS = 40_000;
const KEEP_ALIVE_MS = 10_000;
const MAX_SITES = 20;

export class SiteError extends Error {}

// Only real web pages over HTTPS.
export function cleanSiteUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function isRecipe(recipe) {
  return (
    typeof recipe === "object" &&
    recipe !== null &&
    typeof recipe.item === "string" &&
    recipe.item !== "" &&
    typeof recipe.title === "string" &&
    typeof recipe.date === "string" &&
    (recipe.done === null || typeof recipe.done === "string") &&
    (recipe.doneText === undefined || recipe.doneText === null || typeof recipe.doneText === "string")
  );
}

// The taught sites the app asked about, keeping only well-formed ones.
export function cleanSites(sites) {
  if (!Array.isArray(sites)) return [];
  return sites
    .filter((site) => typeof site?.id === "string" && site.id !== "" && cleanSiteUrl(site.url) && isRecipe(site.recipe))
    .slice(0, MAX_SITES)
    .map((site) => ({ id: site.id, url: cleanSiteUrl(site.url), recipe: site.recipe }));
}

// Opens url in a tab and runs work(tabId) once it has loaded, then closes it (unless keepOpen).
export function withTab(url, work, { active = false, keepOpen = false, tabs = chrome.tabs } = {}) {
  return new Promise((resolve, reject) => {
    let tabId = null;
    let started = false;
    const finish = (settle) => {
      clearTimeout(timer);
      clearInterval(keepAlive);
      tabs.onUpdated.removeListener(listen);
      if (tabId !== null && !keepOpen) tabs.remove(tabId).catch(() => {});
      settle();
    };
    const listen = (updatedId, info) => {
      if (started || updatedId !== tabId || info.status !== "complete") return;
      started = true;
      Promise.resolve(work(tabId)).then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      );
    };
    const timer = setTimeout(() => finish(() => reject(new SiteError("The site took too long to open."))), OPEN_WAIT_MS);
    const keepAlive = setInterval(() => tabs.query({ active: true }).catch(() => {}), KEEP_ALIVE_MS);
    tabs.onUpdated.addListener(listen);
    tabs
      .create({ url, active })
      .then((tab) => {
        tabId = tab.id;
      })
      .catch(() => finish(() => reject(new SiteError("Couldn't open the site in a tab."))));
  });
}

// Opens the site in a tab you can see and starts the picker bar there. Gives the tab's id.
export function startTeaching(url, { tabs = chrome.tabs, scripting = chrome.scripting } = {}) {
  const address = cleanSiteUrl(url);
  if (!address) return Promise.reject(new SiteError("That isn't a web address starting with https://."));
  return withTab(
    address,
    async (tabId) => {
      await scripting.executeScript({ target: { tabId }, files: ["recipe.js", "picker.js"] });
      return tabId;
    },
    { active: true, keepOpen: true, tabs },
  );
}

// Reads one taught site's assignments: [{ title, date, done, link }] as written on the page.
export function readSite(site, { tabs = chrome.tabs, scripting = chrome.scripting } = {}) {
  return withTab(
    site.url,
    async (tabId) => {
      await scripting.executeScript({ target: { tabId }, files: ["recipe.js"] });
      const [answer] = await scripting.executeScript({ target: { tabId }, func: (recipe) => globalThis.courseworkRecipe.waitAndRead(recipe), args: [site.recipe] });
      const items = Array.isArray(answer?.result) ? answer.result : [];
      if (items.length === 0) throw new SiteError("Found no assignments there. Are you signed in to that site in Edge?");
      return items;
    },
    { tabs },
  );
}

// Every taught site, one at a time (so only one extra tab opens at once): { [id]: { items } or { error } }.
export async function readSites(sites, read = readSite) {
  const answers = {};
  for (const site of cleanSites(sites)) {
    try {
      answers[site.id] = { items: await read(site) };
    } catch (error) {
      answers[site.id] = { error: error instanceof SiteError ? error.message : "Couldn't read that site. Click Refresh to try again." };
    }
  }
  return answers;
}
