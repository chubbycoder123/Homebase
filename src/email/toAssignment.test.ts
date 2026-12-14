import { describe, expect, it } from "vitest";
import { cleanSubject, draftFromEmail } from "./toAssignment";

const sent = new Date(2026, 9, 14, 9, 0); // Wed Oct 14
const email = (subject: string, snippet: string) => ({ subject, snippet, date: sent, link: "https://mail.google.com/mail/u/0/#all/abc" });

describe("draftFromEmail", () => {
  it("fills in the name, class, due date, and time from the email", () => {
    const draft = draftFromEmail(email("[CHEM 202] Lab report 4", "Reminder: the lab report is due Oct 23 at 5 PM. Late work loses 10%."), ["CHEM 202", "MATH 231"]);
    expect(draft).toEqual({
      title: "Lab report 4",
      course: "CHEM 202",
      day: "2026-10-23",
      time: "17:00",
      url: "https://mail.google.com/mail/u/0/#all/abc",
      source: "[CHEM 202] Lab report 4",
    });
  });

  it("understands a weekday like 'due Friday'", () => {
    const draft = draftFromEmail(email("Fwd: MATH231 worksheet", "Worksheet 14 is due Friday."), ["MATH 231"]);
    expect(draft.course).toBe("MATH 231");
    expect(draft.day).toBe("2026-10-16");
  });

  it("leaves the date empty when the email doesn't say when it's due", () => {
    const draft = draftFromEmail(email("Office hours moved", "Office hours on Oct 20 are in room 1002."), []);
    expect(draft.day).toBe("");
    expect(draft.course).toBe("");
  });
});

describe("cleanSubject", () => {
  it("strips Re:/Fwd: and [tags]", () => {
    expect(cleanSubject("Re: Fwd: [CS 124] MP due")).toBe("MP due");
    expect(cleanSubject("[only a tag]")).toBe("[only a tag]");
  });
});
