// Site blocking during focus time. The app can't block sites itself, so it tells the companion
// browser extension (in the extension/ folder) when focus starts and stops, and which sites to block.

export const DEFAULT_BLOCKED_SITES = ["youtube.com"];
export const MAX_BLOCKED_SITES = 50;

// Messages between the app page and the extension's content script.
export const APP_MESSAGE_SOURCE = "coursework-focus";
export const EXTENSION_MESSAGE_SOURCE = "coursework-extension";

export interface BlockingSettings {
  enabled: boolean;
  sites: string[];
  // When the list last changed (ms since 1970); the app and the extension keep whichever is newer.
  updatedAt: number;
}

export const DEFAULT_BLOCKING: BlockingSettings = { enabled: true, sites: DEFAULT_BLOCKED_SITES, updatedAt: 0 };

export interface FocusState {
  active: boolean;
  // When the current focus session ends (ms since 1970), so the extension can unblock on its own.
  endsAt: number;
  sites: string[];
}

// Turns whatever was typed ("https://www.youtube.com/watch?v=1", "YouTube.com") into a bare
// domain ("youtube.com"), or null if it isn't one. Blocking a domain also blocks its subdomains.
export function normalizeSite(text: string): string | null {
  let site = text.trim().toLowerCase();
  site = site.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site) && !site.split(".").some((part) => part.startsWith("-") || part.endsWith("-")) ? site : null;
}

// The online app; blocking it (or a site it's part of, like workers.dev) would block this app.
const ONLINE_APP_HOST = "coursework-dashboard.coursework.workers.dev";

export function siteProblem(text: string, sites: string[]): string | null {
  const site = normalizeSite(text);
  if (!site) {
    return "That doesn't look like a website. Try something like youtube.com.";
  }
  if (sites.includes(site)) {
    return `${site} is already on your list.`;
  }
  if (site === "localhost" || site.endsWith(".localhost") || ONLINE_APP_HOST === site || ONLINE_APP_HOST.endsWith(`.${site}`)) {
    return "That would block this app.";
  }
  if (sites.length >= MAX_BLOCKED_SITES) {
    return `You can block up to ${MAX_BLOCKED_SITES} sites.`;
  }
  return null;
}

export function sanitizeBlocking(raw: unknown): BlockingSettings {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const sites = cleanSites(source.sites) ?? DEFAULT_BLOCKED_SITES;
  const updatedAt = typeof source.updatedAt === "number" && Number.isFinite(source.updatedAt) ? source.updatedAt : 0;
  return { enabled: typeof source.enabled === "boolean" ? source.enabled : DEFAULT_BLOCKING.enabled, sites, updatedAt };
}

// Valid, de-duplicated sites from a saved or received list, or null if it isn't a list.
export function cleanSites(raw: unknown): string[] | null {
  return Array.isArray(raw)
    ? [...new Set(raw.map((site) => (typeof site === "string" ? normalizeSite(site) : null)).filter((site): site is string => site !== null))].slice(0, MAX_BLOCKED_SITES)
    : null;
}
