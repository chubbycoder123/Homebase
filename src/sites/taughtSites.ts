// Websites taught in 🌐 Sites → Add a website. The extension learns a "recipe" from three clicks
// (an assignment's name, its due date, and what shows it's done) and reads every similar item on
// each Refresh; this turns those items into assignments, reading due dates however the site writes them.

import type { Assignment } from "../assignments";

export interface SiteRecipe {
  item: string; // a page pattern for each assignment
  title: string; // where its name is, inside the item ("" means the item itself)
  date: string; // where its due date is
  done: string | null; // what shows it's done, or null if the site doesn't show it
  doneText: string | null; // the word that means done (like "submitted"), when the mark is just text
}

export interface TaughtSite {
  id: string;
  name: string; // shown as the assignments' class, like "CS 124"
  url: string; // the page that lists the assignments
  recipe: SiteRecipe;
  dueOffsetDays: number; // due this many days after the date shown (CS 124's homework is due the next day)
}

// One item as read from the page.
export interface SiteItem {
  title: string;
  date: string;
  done: boolean;
  link: string;
}

export const MAX_SITE_NAME_LENGTH = 40;
export const MAX_OFFSET_DAYS = 14;
const MAX_PATTERN_LENGTH = 2000;

export function cleanSiteUrl(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

// The id a taught site's switch uses in 🌐 Sites (built-in sites use "owl" and "cs124").
export function siteSwitchId(site: TaughtSite): string {
  return `site:${site.id}`;
}

const isPattern = (value: unknown, allowEmpty: boolean): value is string => typeof value === "string" && value.length <= MAX_PATTERN_LENGTH && (allowEmpty || value !== "");

export function cleanRecipe(value: unknown): SiteRecipe | null {
  if (typeof value !== "object" || value === null) return null;
  const { item, title, date, done, doneText } = value as Record<string, unknown>;
  if (!isPattern(item, false) || !isPattern(title, true) || !isPattern(date, true)) return null;
  if (done !== null && !isPattern(done, false)) return null;
  const word = typeof doneText === "string" && doneText.length <= 40 ? doneText : null;
  return { item, title, date, done, doneText: done === null ? null : word };
}

export function cleanTaughtSites(value: unknown): TaughtSite[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((each): TaughtSite[] => {
    if (typeof each !== "object" || each === null) return [];
    const { id, name, url, recipe, dueOffsetDays } = each as Record<string, unknown>;
    const cleanUrl = typeof url === "string" ? cleanSiteUrl(url) : null;
    const cleanedRecipe = cleanRecipe(recipe);
    if (typeof id !== "string" || id === "" || typeof name !== "string" || name.trim() === "" || !cleanUrl || !cleanedRecipe) return [];
    const offset = typeof dueOffsetDays === "number" && Number.isInteger(dueOffsetDays) ? Math.min(Math.max(dueOffsetDays, 0), MAX_OFFSET_DAYS) : 0;
    return [{ id, name: name.trim().slice(0, MAX_SITE_NAME_LENGTH), url: cleanUrl, recipe: cleanedRecipe, dueOffsetDays: offset }];
  });
}

export function cleanSiteItems(value: unknown): SiteItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((each): SiteItem[] => {
    if (typeof each !== "object" || each === null) return [];
    const { title, date, done, link } = each as Record<string, unknown>;
    if (typeof title !== "string" || title.trim() === "" || typeof date !== "string") return [];
    const cleanLink = typeof link === "string" ? cleanSiteUrl(link) : null;
    return [{ title: title.slice(0, 300), date: date.slice(0, 120), done: done === true, link: cleanLink ?? "" }];
  });
}

// Saved items for each site, by site id.
export function cleanSiteItemsBySite(value: unknown): Record<string, SiteItem[]> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([id, items]) => [id, cleanSiteItems(items)]));
}

// What's wrong with a new site's name and address, or null if they're fine.
export function siteProblem(name: string, url: string, existing: TaughtSite[]): string | null {
  if (name.trim() === "") return "Give the site a name, like the class it's for.";
  if (name.trim().length > MAX_SITE_NAME_LENGTH) return `Keep the name under ${MAX_SITE_NAME_LENGTH} characters.`;
  if (url.trim() === "") return "Paste the address of the page that lists your assignments.";
  if (!cleanSiteUrl(url)) return "That doesn't look like a web address. Copy it from Edge's address bar; it starts with https://.";
  if (existing.some((site) => site.name.toLowerCase() === name.trim().toLowerCase())) return "You already have a site with that name. Pick another name.";
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";

export interface DueText {
  year: number;
  month: number; // 1-12
  day: number;
  time: string; // "HH:MM", or "" if the text has no time
}

function validDate(year: number, month: number, day: number): boolean {
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

// A date written without a year is the one nearest to now (so "Jan 3" in December is next year).
function nearestYear(month: number, day: number, now: Date): number {
  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].filter((year) => validDate(year, month, day));
  return years.reduce((best, year) => (Math.abs(new Date(year, month - 1, day).getTime() - now.getTime()) < Math.abs(new Date(best, month - 1, day).getTime() - now.getTime()) ? year : best), years[0] ?? now.getFullYear());
}

function fullYear(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const year = Number(text);
  return text.length === 2 ? 2000 + year : year;
}

function timeIn(text: string): string {
  if (/\bnoon\b/.test(text)) return "12:00";
  if (/\bmidnight\b/.test(text)) return "23:59";
  const twelveHour = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/.exec(text);
  if (twelveHour) {
    const hour = Number(twelveHour[1]);
    const minute = Number(twelveHour[2] ?? "0");
    if (hour >= 1 && hour <= 12 && minute < 60) {
      const pm = twelveHour[3].startsWith("p");
      return `${String((hour % 12) + (pm ? 12 : 0)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }
  const twentyFour = /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/.exec(text);
  return twentyFour ? `${twentyFour[1].padStart(2, "0")}:${twentyFour[2]}` : "";
}

// Reads a due date however a site writes it: "11/05/2026", "2026-11-05", "Nov 5", "Thursday,
// November 5, 2026 at 11:59 PM", "5 Nov 2026", "tomorrow at 5pm". Null if there's no date.
export function parseDueText(text: string, now: Date): DueText | null {
  const lower = text.toLowerCase().replace(/\s+/g, " ");
  const time = timeIn(lower);
  const result = (year: number | undefined, month: number, day: number): DueText | null => {
    const fullYearValue = year ?? nearestYear(month, day, now);
    return validDate(fullYearValue, month, day) ? { year: fullYearValue, month, day, time } : null;
  };

  // The date part of "2026-11-05", or of "2026-11-05t23:59" with the time glued on.
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})(?![\d-])/.exec(lower);
  if (iso) return result(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const slashed = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?\b/.exec(lower);
  if (slashed) return result(fullYear(slashed[3]), Number(slashed[1]), Number(slashed[2]));
  const monthFirst = new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`).exec(lower);
  if (monthFirst) return result(fullYear(monthFirst[3]), MONTHS.indexOf(monthFirst[1].slice(0, 3)) + 1, Number(monthFirst[2]));
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4}))?`).exec(lower);
  if (dayFirst) return result(fullYear(dayFirst[3]), MONTHS.indexOf(dayFirst[2].slice(0, 3)) + 1, Number(dayFirst[1]));
  const relative = /\b(today|tonight|tomorrow|yesterday)\b/.exec(lower);
  if (relative) {
    const shift = relative[1] === "tomorrow" ? 1 : relative[1] === "yesterday" ? -1 : 0;
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    return { year: day.getFullYear(), month: day.getMonth() + 1, day: day.getDate(), time };
  }
  return null;
}

// The name without the date, when the site writes both together ("Thu 11/05/2026: Trees" → "Trees").
export function titleWithoutDate(title: string, date: string): string {
  const trimmed = title.trim();
  if (date.trim() === "" || date.trim() === trimmed) return trimmed;
  const without = trimmed.replace(date.trim(), " ").replace(/^[\s:|,•·–—-]+|[\s:|,•·–—-]+$/g, "").replace(/\s+/g, " ");
  return without === "" ? trimmed : without;
}

function dueOf(site: TaughtSite, item: SiteItem, now: Date): { due: Date; allDay: boolean } | null {
  const parsed = parseDueText(item.date, now);
  if (!parsed) return null;
  const [hour, minute] = parsed.time ? parsed.time.split(":").map(Number) : [23, 59];
  return { due: new Date(parsed.year, parsed.month - 1, parsed.day + site.dueOffsetDays, hour, minute), allDay: parsed.time === "" };
}

function itemId(site: TaughtSite, title: string, due: Date): string {
  const day = `${due.getFullYear()}-${due.getMonth() + 1}-${due.getDate()}`;
  return `site:${site.id}:${title.toLowerCase().slice(0, 80)}|${day}`;
}

// The site's items as list rows (each with the item it came from), in the site's name as their
// class. Items without a readable date are left out, and repeats are listed once.
function rowsWithItems(site: TaughtSite, items: SiteItem[], now: Date): { row: Assignment; item: SiteItem }[] {
  const seen = new Set<string>();
  return items.flatMap((item) => {
    const when = dueOf(site, item, now);
    if (!when) return [];
    const title = titleWithoutDate(item.title, item.date);
    const id = itemId(site, title, when.due);
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ row: { id, title, course: site.name, due: when.due, allDay: when.allDay, url: item.link || site.url }, item }];
  });
}

export function siteItemsToAssignments(site: TaughtSite, items: SiteItem[], now: Date): Assignment[] {
  return rowsWithItems(site, items, now).map(({ row }) => row);
}

// The rows to check off: the ones the site shows as done.
export function siteDoneIds(site: TaughtSite, items: SiteItem[], now: Date): string[] {
  return rowsWithItems(site, items, now)
    .filter(({ item }) => item.done)
    .map(({ row }) => row.id);
}

// How many items have a date the app could read, for the preview after teaching.
export function readableCount(items: SiteItem[], now: Date): number {
  return items.filter((item) => parseDueText(item.date, now) !== null).length;
}

export function newSiteId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
