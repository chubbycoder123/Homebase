import { describe as group, expect, it } from "vitest";
import { describe, stripForwardPrefix, unwrapForwarded } from "./forwarded";

// The shape Outlook uses when an Illinois email is forwarded to Gmail.
const OUTLOOK_FORWARD = [
  "________________________________",
  "From: students <students-bounces@cs124.org> On Behalf Of Challen, Geoffrey Werner <challen@illinois.edu>",
  "Sent: Monday, October 12, 2026 11:26:57 AM (UTC-06:00) Central Time (US & Canada)",
  "To: students@cs124.org",
  "Subject: 2026-10-12: CS 124 Sites Are Down Due to a Campus Storage Problem",
  "",
  "Hi everyone. Our sites are down because of a campus storage problem.",
  "Deadlines this week will be extended.",
].join("\r\n");

group("unwrapForwarded", () => {
  it("finds the original sender, subject, and message in an Outlook forward", () => {
    const result = unwrapForwarded(OUTLOOK_FORWARD, "FW: 2026-10-12: CS 124 Sites Are Down Due to a Campus Storage Problem");
    expect(result.from).toBe("Challen, Geoffrey Werner <challen@illinois.edu>");
    expect(result.subject).toBe("2026-10-12: CS 124 Sites Are Down Due to a Campus Storage Problem");
    expect(result.text).toBe("Hi everyone. Our sites are down because of a campus storage problem.\nDeadlines this week will be extended.");
  });

  it("handles Gmail's forwarded-message divider", () => {
    const body = "---------- Forwarded message ---------\nFrom: Canvas <notifications@instructure.com>\nDate: Mon, Oct 12\nSubject: Quiz 3\nTo: me\n\nQuiz 3 is now open.";
    expect(unwrapForwarded(body, "Fwd: Quiz 3")).toEqual({ from: "Canvas <notifications@instructure.com>", subject: "Quiz 3", text: "Quiz 3 is now open." });
  });

  it("leaves ordinary emails alone", () => {
    const body = "Reminder: Quiz 3 is due Friday.\nFrom: the course staff";
    expect(unwrapForwarded(body, "MATH 231 Quiz 3")).toEqual({ from: null, subject: "MATH 231 Quiz 3", text: body });
  });
});

group("subjects and previews", () => {
  it("drops FW:/Fwd: prefixes", () => {
    expect(stripForwardPrefix("FW: Fwd: Midterm Grades")).toBe("Midterm Grades");
    expect(stripForwardPrefix("Midterm Grades")).toBe("Midterm Grades");
  });

  it("shortens long messages on a whole word", () => {
    const preview = describe(`${"word ".repeat(100)}end`);
    expect(preview.length).toBeLessThanOrEqual(301);
    expect(preview.endsWith("word…")).toBe(true);
  });
});
