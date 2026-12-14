// A stand-in Canvas calendar feed for screen tests: a saved feed link, and the app's server
// answering with whatever assignments and events a test gives it (which it can change later, like
// Canvas does between refreshes).

import { vi } from "vitest";
import { saveFeedUrl } from "../storage";

export interface FeedItem {
  // "event-assignment-…" for assignments; anything else is a calendar event (like an exam).
  uid: string;
  summary: string;
  due: Date;
  allDay?: boolean;
}

const pad = (value: number) => String(value).padStart(2, "0");

function icsDate(date: Date, allDay: boolean): string {
  if (allDay) return `;VALUE=DATE:${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

export function icsFeed(items: FeedItem[]): string {
  const events = items.flatMap((item) => ["BEGIN:VEVENT", `UID:${item.uid}`, `DTSTART${icsDate(item.due, item.allDay ?? false)}`, `SUMMARY:${item.summary}`, "END:VEVENT"]);
  return ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR"].join("\r\n");
}

// An assignment in a Canvas course (the course tag is how Canvas writes it).
export function canvasAssignment(id: number, title: string, due: Date, course = "math_231_120268_260836"): FeedItem {
  return { uid: `event-assignment-${id}`, summary: `${title} [${course}]`, due };
}

// A time some hours (or fractions of one) from now.
export function hoursFromNow(hours: number): Date {
  return new Date(Date.now() + hours * 3_600_000);
}

export interface FakeCanvas {
  items: FeedItem[];
  // What the server answers instead of the feed, like a 404 or Canvas being down.
  failWith: { status: number; text: string } | null;
  requests: number;
}

// Saves a feed link and makes the server answer with the fake feed. Other server routes answer
// "Not signed in", like a first visit.
export function serveCanvas(items: FeedItem[]): FakeCanvas {
  const canvas: FakeCanvas = { items, failWith: null, requests: 0 };
  saveFeedUrl("https://canvas.illinois.edu/feeds/calendars/user_abc123.ics");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url !== "/api/canvas-feed") return Response.json({ error: "Not signed in" }, { status: 401 });
      canvas.requests += 1;
      if (canvas.failWith) return new Response(canvas.failWith.text, { status: canvas.failWith.status });
      return new Response(icsFeed(canvas.items), { status: 200 });
    }),
  );
  return canvas;
}
