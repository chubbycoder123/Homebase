// The pop-up shown when the extension's toolbar icon is clicked: view and edit the block list.
// Saving it here also updates the app (see content.js), and applies right away mid-session.

const DEFAULT_SITES = ["youtube.com"];
const MAX_SITES = 50;

const list = document.getElementById("sites");
const empty = document.getElementById("empty");
const form = document.getElementById("add-form");
const input = document.getElementById("site");
const error = document.getElementById("error");
const status = document.getElementById("status");

// Same rules as normalizeSite in the app (src/focus/blocking.ts).
function normalizeSite(text) {
  const site = text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/^www\./, "");
  const valid = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site) && !site.split(".").some((part) => part.startsWith("-") || part.endsWith("-"));
  return valid ? site : null;
}

async function loadSites() {
  const { blockList } = await chrome.storage.local.get("blockList");
  return blockList?.sites ?? DEFAULT_SITES;
}

async function saveSites(sites) {
  await chrome.storage.local.set({ blockList: { sites, updatedAt: Date.now() } });
  render(sites);
}

function showError(message) {
  error.textContent = message;
  error.hidden = !message;
}

function render(sites) {
  list.replaceChildren(
    ...sites.map((site) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = site;
      const remove = document.createElement("button");
      remove.className = "remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Stop blocking ${site}`);
      remove.addEventListener("click", () => void saveSites(sites.filter((s) => s !== site)));
      item.append(name, remove);
      return item;
    }),
  );
  empty.hidden = sites.length > 0;
}

// The online app; blocking it (or a site it's part of, like workers.dev) would block Homebase.
const APP_HOST = "coursework-dashboard.coursework.workers.dev";

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const sites = await loadSites();
  const site = normalizeSite(input.value);
  if (!site) return showError("That doesn't look like a website. Try something like instagram.com.");
  if (sites.includes(site)) return showError(`${site} is already on the list.`);
  if (site === "localhost" || site.endsWith(".localhost") || APP_HOST === site || APP_HOST.endsWith(`.${site}`)) return showError("That would block Homebase.");
  if (sites.length >= MAX_SITES) return showError(`You can block up to ${MAX_SITES} sites.`);
  showError("");
  input.value = "";
  await saveSites([...sites, site]);
});

async function showStatus() {
  const { focus } = await chrome.storage.local.get("focus");
  if (focus?.active && focus.endsAt > Date.now()) {
    const ends = new Date(focus.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    status.textContent = `Blocking now, until your focus session ends at ${ends}.`;
  } else {
    status.textContent = "Sites are blocked only during focus sessions.";
  }
}

void loadSites().then(render);
void showStatus();
