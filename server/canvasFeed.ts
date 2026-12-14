// Canvas does not send CORS headers on calendar feeds, so the browser cannot
// fetch them directly. This server-side helper fetches a feed on the app's
// behalf, but only for Canvas calendar feed links, so it can't be used as an
// open proxy to fetch arbitrary sites.

import { isCanvasFeedUrl } from "../src/feedUrl.ts";

export const CANVAS_USER_AGENT = "CourseworkDashboard/1.0";

export interface FeedResult {
  status: number;
  body: string;
}

export async function fetchCanvasFeed(rawUrl: unknown): Promise<FeedResult> {
  if (typeof rawUrl !== "string" || !isCanvasFeedUrl(rawUrl)) {
    return {
      status: 400,
      body: "That doesn't look like a Canvas calendar feed link. It should start with https://canvas.illinois.edu/feeds/calendars/ and end in .ics.",
    };
  }
  try {
    // Canvas refuses (403) requests that don't say what's asking. Node adds this label on its own,
    // but Cloudflare doesn't, so the online version needs it spelled out.
    const response = await fetch(rawUrl.trim(), { headers: { "User-Agent": CANVAS_USER_AGENT } });
    if (!response.ok) {
      return {
        status: 502,
        body: `Canvas answered with an error (${response.status}). The link may have been reset; copy a fresh one from Canvas → Calendar → Calendar Feed.`,
      };
    }
    return { status: 200, body: await response.text() };
  } catch {
    return { status: 502, body: "Couldn't reach Canvas. Check your internet connection and try again." };
  }
}
