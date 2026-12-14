import { describe, expect, it } from "vitest";
import { parseIcs, parseIcsDate } from "./ics";

// Trimmed from the shape of a real Canvas feed, including a folded line and escaped commas.
const SAMPLE_FEED = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:event-assignment-1",
  "DTSTART;VALUE=DATE;VALUE=DATE:20261012",
  "SUMMARY:HW 11 (11.1) [math_231_120268_260836]",
  "URL;VALUE=URI:https://canvas.illinois.edu/calendar?include_contexts=course_",
  " 73588&month=10#assignment_1",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:event-assignment-2",
  "DTSTART:20260908T220000Z",
  "DTEND:20260908T220000Z",
  "SUMMARY:Week 3 Discussion Problems (9/08\\, 9/10) [chem_202_120268_265938]",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcsDate", () => {
  it("treats a date with no time as due at 11:59 PM local time", () => {
    const parsed = parseIcsDate("20261012");
    expect(parsed?.allDay).toBe(true);
    expect(parsed?.date).toEqual(new Date(2026, 9, 12, 23, 59));
  });

  it("reads exact UTC times", () => {
    expect(parseIcsDate("20260908T220000Z")).toEqual({ date: new Date(Date.UTC(2026, 8, 8, 22, 0, 0)), allDay: false });
  });

  it("rejects garbage", () => {
    expect(parseIcsDate("next tuesday")).toBeNull();
  });
});

describe("parseIcs", () => {
  it("reads every event with its title, date, and unfolded link", () => {
    const events = parseIcs(SAMPLE_FEED);
    expect(events).toHaveLength(2);
    expect(events[0].summary).toBe("HW 11 (11.1) [math_231_120268_260836]");
    expect(events[0].url).toBe("https://canvas.illinois.edu/calendar?include_contexts=course_73588&month=10#assignment_1");
    expect(events[1].summary).toBe("Week 3 Discussion Problems (9/08, 9/10) [chem_202_120268_265938]");
  });

  it("keeps only web links, so a feed can't add a link that runs code", () => {
    const feed = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:a", "DTSTART:20261012", "SUMMARY:Bad link", "URL:javascript:alert(1)", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    expect(parseIcs(feed)[0].url).toBeUndefined();
  });

  it("returns nothing for an empty calendar", () => {
    expect(parseIcs("BEGIN:VCALENDAR\r\nEND:VCALENDAR")).toEqual([]);
  });
});
