import { describe, expect, it } from "vitest";
import type { SiteItem, TaughtSite } from "./taughtSites";
import { cleanRecipe, cleanSiteItems, cleanSiteItemsBySite, cleanTaughtSites, parseDueText, readableCount, siteDoneIds, siteItemsToAssignments, siteProblem, titleWithoutDate } from "./taughtSites";

const NOW = new Date(2026, 10, 5, 12, 0); // Thu, Nov 5, 2026 at noon
const recipe = { item: "li.hw", title: ":scope > a", date: ":scope > i", done: ":scope > b", doneText: null };
const site = (overrides: Partial<TaughtSite> = {}): TaughtSite => ({ id: "phys", name: "PHYS 211", url: "https://phys.example.edu/hw", recipe, dueOffsetDays: 0, ...overrides });
const item = (title: string, date: string, done = false, link = ""): SiteItem => ({ title, date, done, link });
const day = (text: string) => {
  const parsed = parseDueText(text, NOW);
  return parsed && `${parsed.year}-${parsed.month}-${parsed.day}${parsed.time ? ` ${parsed.time}` : ""}`;
};

describe("reading due dates however a site writes them", () => {
  it("reads numbers, ISO, and written-out dates", () => {
    expect(day("11/05/2026")).toBe("2026-11-5");
    expect(day("Thu 11/05/2026")).toBe("2026-11-5");
    expect(day("11/5/26")).toBe("2026-11-5");
    expect(day("2026-11-05")).toBe("2026-11-5");
    expect(day("Due 2026-11-05T23:59")).toBe("2026-11-5 23:59");
    expect(day("November 5, 2026")).toBe("2026-11-5");
    expect(day("Thursday, Nov. 5th 2026 at 11:59 PM")).toBe("2026-11-5 23:59");
    expect(day("5 November 2026")).toBe("2026-11-5");
    expect(day("the 5th of Nov")).toBe("2026-11-5");
    expect(day("Sept 30")).toBe("2026-9-30");
  });

  it("reads times in 12- and 24-hour styles, noon, and midnight", () => {
    expect(day("Nov 5 at 5pm")).toBe("2026-11-5 17:00");
    expect(day("Nov 5, 9:30 a.m.")).toBe("2026-11-5 09:30");
    expect(day("Nov 5 12:00 AM")).toBe("2026-11-5 00:00");
    expect(day("Nov 5 12:15 PM")).toBe("2026-11-5 12:15");
    expect(day("Nov 5 17:45")).toBe("2026-11-5 17:45");
    expect(day("Nov 5 at noon")).toBe("2026-11-5 12:00");
    expect(day("Nov 5 by midnight")).toBe("2026-11-5 23:59");
    // Not times: "13pm" and "25:00".
    expect(day("Nov 5 13pm")).toBe("2026-11-5");
    expect(day("Nov 5 25:00")).toBe("2026-11-5");
  });

  it("reads today, tonight, tomorrow, and yesterday", () => {
    expect(day("Due today")).toBe("2026-11-5");
    expect(day("tonight at 11:59pm")).toBe("2026-11-5 23:59");
    expect(day("Due tomorrow at 9am")).toBe("2026-11-6 09:00");
    expect(day("yesterday")).toBe("2026-11-4");
  });

  it("picks the nearest year when the site leaves it out", () => {
    // In early November, "Jan 3" is the coming January and "Aug 24" is this fall.
    expect(day("Jan 3")).toBe("2027-1-3");
    expect(day("Aug 24")).toBe("2026-8-24");
    expect(day("12/31")).toBe("2026-12-31");
    // Near New Year, "Dec 30" is the past few days, not next December.
    const newYear = new Date(2027, 0, 2);
    expect(parseDueText("Dec 30", newYear)).toEqual({ year: 2026, month: 12, day: 30, time: "" });
  });

  it("returns nothing for text without a real date", () => {
    expect(day("No due date")).toBeNull();
    expect(day("")).toBeNull();
    expect(day("Homework 3")).toBeNull();
    expect(day("2/30/2026")).toBeNull();
    expect(day("13/45/2026")).toBeNull();
    // Feb 29 only in a leap year.
    expect(day("2/29/2028")).toBe("2028-2-29");
    expect(day("2/29/2027")).toBeNull();
  });
});

describe("turning a site's items into assignments", () => {
  it("lists each in the site's name, due on its date (or that many days after), by the end of the day without a time", () => {
    const [row] = siteItemsToAssignments(site(), [item("Problem set 7", "Nov 9", false, "https://phys.example.edu/hw/7")], NOW);
    expect(row).toMatchObject({ title: "Problem set 7", course: "PHYS 211", allDay: true, url: "https://phys.example.edu/hw/7" });
    expect(row.due).toEqual(new Date(2026, 10, 9, 23, 59));
    // CS 124's homework is due the day after the lesson's date, even across a month's end.
    const [next] = siteItemsToAssignments(site({ dueOffsetDays: 1 }), [item("Lesson", "Sat 10/31/2026")], NOW);
    expect(next.due).toEqual(new Date(2026, 10, 1, 23, 59));
  });

  it("takes the date out of the name when the site writes them together", () => {
    expect(titleWithoutDate("Thu 11/05/2026: Trees", "Thu 11/05/2026")).toBe("Trees");
    expect(titleWithoutDate("HW 1 — due 11/12", "HW 1 — due 11/12")).toBe("HW 1 — due 11/12");
    expect(titleWithoutDate("Quiz | Nov 5", "Nov 5")).toBe("Quiz");
    expect(titleWithoutDate("Nov 5", "Nov 5")).toBe("Nov 5");
  });

  it("uses the site's page when an item has no link of its own, and leaves out items without a readable date", () => {
    const rows = siteItemsToAssignments(site(), [item("Reading", "Nov 7"), item("Someday", "TBD")], NOW);
    expect(rows.map((row) => [row.title, row.url])).toEqual([["Reading", "https://phys.example.edu/hw"]]);
    expect(readableCount([item("a", "Nov 7"), item("b", "TBD")], NOW)).toBe(1);
  });

  it("keeps the same id on every check (so check-offs stick) and lists repeats once", () => {
    const first = siteItemsToAssignments(site(), [item("Lab 2", "Nov 9")], NOW)[0].id;
    const later = siteItemsToAssignments(site(), [item("Lab 2", "Nov 9")], new Date(2026, 10, 8))[0].id;
    expect(later).toBe(first);
    expect(siteItemsToAssignments(site(), [item("Lab 2", "Nov 9"), item("Lab 2", "Nov 9")], NOW)).toHaveLength(1);
    // Two sites never share ids, even with the same homework names.
    const other = siteItemsToAssignments(site({ id: "chem" }), [item("Lab 2", "Nov 9")], NOW)[0].id;
    expect(other).not.toBe(first);
  });

  it("checks off only what the site shows done", () => {
    const items = [item("Lab 1", "Nov 2", true), item("Lab 2", "Nov 9"), item("Lab 1", "Nov 2", true), item("Mystery", "TBD", true)];
    const rows = siteItemsToAssignments(site(), items, NOW);
    expect(siteDoneIds(site(), items, NOW)).toEqual([rows[0].id]);
  });
});

describe("checking a new site and saved data", () => {
  it("explains what's wrong with a new site's name or address", () => {
    expect(siteProblem("", "https://x.edu", [])).toMatch(/Give the site a name/);
    expect(siteProblem("x".repeat(41), "https://x.edu", [])).toMatch(/under 40/);
    expect(siteProblem("PHYS", "", [])).toMatch(/Paste the address/);
    expect(siteProblem("PHYS", "phys.example.edu", [])).toMatch(/starts with https/);
    expect(siteProblem("PHYS", "http://phys.example.edu", [])).toMatch(/starts with https/);
    expect(siteProblem("phys 211", "https://x.edu", [site()])).toMatch(/already have a site with that name/);
    expect(siteProblem(" CHEM ", "  https://x.edu  ", [site()])).toBeNull();
  });

  it("keeps only well-formed saved sites, trimming and limiting what it can", () => {
    const good = site();
    expect(cleanTaughtSites([good, { ...good, id: "" }, { ...good, url: "javascript:alert(1)" }, { ...good, recipe: { item: "" } }, { ...good, name: "  " }, null])).toEqual([good]);
    expect(cleanTaughtSites([{ ...good, dueOffsetDays: 99 }])[0].dueOffsetDays).toBe(14);
    expect(cleanTaughtSites([{ ...good, dueOffsetDays: -3 }])[0].dueOffsetDays).toBe(0);
    expect(cleanTaughtSites([{ ...good, dueOffsetDays: "2" }])[0].dueOffsetDays).toBe(0);
    expect(cleanTaughtSites("garbage")).toEqual([]);
  });

  it("keeps only well-formed recipes and items", () => {
    expect(cleanRecipe({ ...recipe, done: null, doneText: "submitted" })).toEqual({ ...recipe, done: null, doneText: null });
    expect(cleanRecipe({ ...recipe, title: 5 })).toBeNull();
    expect(cleanRecipe({ ...recipe, item: "x".repeat(3000) })).toBeNull();
    expect(cleanSiteItems([item("a", "Nov 5", true, "https://x.edu/a"), item("", "Nov 5"), { title: "b", date: 5 }, item("c", "Nov 6", false, "javascript:alert(1)")])).toEqual([
      item("a", "Nov 5", true, "https://x.edu/a"),
      item("c", "Nov 6", false, ""),
    ]);
    expect(cleanSiteItemsBySite({ phys: [item("a", "Nov 5")], bad: "x" })).toEqual({ phys: [item("a", "Nov 5")], bad: [] });
    expect(cleanSiteItemsBySite([1, 2])).toEqual({});
  });
});
