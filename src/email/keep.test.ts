import { describe, expect, it } from "vitest";
import type { EmailSummary } from "./classify";
import { isEmailSnoozed, pinEmail, pruneSnoozes, returnedEmails, sanitizeEmailSnoozes, sanitizePins, snoozeEmail, unpinEmail, wakeEmail } from "./keep";

const now = new Date(2026, 9, 20, 9, 0);
const email = (id: string): EmailSummary => ({ id, from: "Prof <prof@illinois.edu>", subject: `Subject ${id}`, snippet: "Exam room change", date: new Date(2026, 9, 18), link: `https://mail.google.com/mail/u/0/#all/${id}` });

describe("pins", () => {
  it("keeps a copy of a pinned email, newest pin first, and unpins it", () => {
    let pins = pinEmail([], email("a"), now);
    pins = pinEmail(pins, email("b"), new Date(now.getTime() + 1000));
    expect(pins.map((pin) => pin.email.id)).toEqual(["b", "a"]);
    expect(pins[1].email.subject).toBe("Subject a");
    expect(unpinEmail(pins, "b").map((pin) => pin.email.id)).toEqual(["a"]);
  });
});

describe("snoozes", () => {
  const tomorrow = new Date(2026, 9, 21).getTime();

  it("hides an email until its day, then lists it again even if it's old", () => {
    const snoozes = snoozeEmail([], email("a"), tomorrow);
    expect(isEmailSnoozed(snoozes, "a", now)).toBe(true);
    expect(returnedEmails(snoozes, now)).toEqual([]);
    const later = new Date(2026, 9, 21, 0, 1);
    expect(isEmailSnoozed(snoozes, "a", later)).toBe(false);
    expect(returnedEmails(snoozes, later).map((e) => e.id)).toEqual(["a"]);
    expect(returnedEmails(snoozes, later)[0].date).toEqual(new Date(2026, 9, 18));
  });

  it("brings an email back right away, and forgets it two weeks after it returns", () => {
    const woken = wakeEmail(snoozeEmail([], email("a"), tomorrow), "a", now);
    expect(isEmailSnoozed(woken, "a", now)).toBe(false);
    expect(pruneSnoozes(woken, new Date(2026, 10, 2))).toHaveLength(1);
    expect(pruneSnoozes(woken, new Date(2026, 10, 4))).toHaveLength(0);
  });

  it("drops broken saved pins and snoozes", () => {
    const pins = pinEmail([], email("a"), now);
    expect(sanitizePins([...pins, { email: { id: "x" }, pinnedAt: 1 }, null])).toEqual(pins);
    const snoozes = snoozeEmail([], email("a"), tomorrow);
    expect(sanitizeEmailSnoozes([...snoozes, { email: { ...snoozes[0].email, link: "javascript:alert(1)" }, until: 1 }])).toEqual(snoozes);
  });
});
