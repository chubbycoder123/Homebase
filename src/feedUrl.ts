// Shared by the page (to check what the user pasted) and the server (to refuse anything else).

const ALLOWED_HOST = "canvas.illinois.edu";
const FEED_PATH = /^\/feeds\/calendars\/[A-Za-z0-9_-]+\.ics$/;

export function isCanvasFeedUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  return url.protocol === "https:" && url.hostname === ALLOWED_HOST && FEED_PATH.test(url.pathname) && !url.search;
}
