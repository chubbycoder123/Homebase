import { describe, expect, it } from "vitest";
import { classifyEmail, SECTION_LIMIT, shownInSection } from "./classify";

const COURSES = ["MATH 231", "CHEM 202", "LAS 122"];

function email(from: string, subject: string, snippet = "") {
  return { from, subject, snippet };
}

describe("classifyEmail", () => {
  it("marks school mail with a deadline as mandatory, with reasons", () => {
    const result = classifyEmail(email("Prof. Smith <smith@illinois.edu>", "MATH231 Quiz 2 moved", "Quiz 2 is due Monday."), COURSES);
    expect(result.importance).toBe("mandatory");
    expect(result.reasons).toContain("mentions an exam or quiz");
    expect(result.reasons).toContain("mentions MATH 231");
  });

  it("marks Canvas announcements without a deadline as useful", () => {
    const result = classifyEmail(email("Canvas <notifications@instructure.com>", "Recent Canvas Notifications", "Announcement: lab notes posted"), COURSES);
    expect(result.importance).toBe("useful");
    expect(result.reasons).toEqual(["is a Canvas notification", "is an announcement"]);
  });

  it("ignores ads even when they use deadline words", () => {
    const result = classifyEmail(email("Deals <promo@store.com>", "Last chance! Sale ends, offer due to expire"), COURSES);
    expect(result).toEqual({ importance: null, reasons: [], skipped: null });
  });

  it("notices a course code even from a non-school address", () => {
    expect(classifyEmail(email("friend@gmail.com", "CHEM 202 study group tonight"), COURSES).importance).toBe("useful");
  });
});

describe("stricter rules that still keep what you have to do", () => {
  const filtered = (from: string, subject: string, snippet = "") => classifyEmail(email(from, subject, snippet), COURSES);

  it("no longer counts an email just because it's from an @illinois.edu address", () => {
    const result = filtered("Student Affairs <studentaffairs@illinois.edu>", "Fall wellness tips", "Ten ways to rest well this semester.");
    expect(result.importance).toBeNull();
    expect(result.skipped).toBe("is from Illinois but isn't about your classes");
  });

  it("leaves out campus newsletters and celebrations, even with deadline words", () => {
    const newsletter = filtered("LAS News <lasnews@illinois.edu>", "LAS Weekly Newsletter", "Register by Friday for the career fair. Unsubscribe");
    expect(newsletter.importance).toBeNull();
    expect(newsletter.skipped).toBe("looks like a newsletter or campus event");
    const party = filtered("Illini Union <union@illinois.edu>", "Join us to celebrate Homecoming!", "Free food, music, and games. You must bring your i-card.");
    expect(party.importance).toBeNull();
    expect(party.skipped).toBe("looks like a newsletter or campus event");
    expect(filtered("events@illinois.edu", "Save the date: Engineering Open House").importance).toBeNull();
  });

  it("still keeps university deadlines that aren't about one class", () => {
    const registrar = filtered("Office of the Registrar <registrar@illinois.edu>", "Action required: confirm your spring registration", "You must confirm by November 10.");
    expect(registrar.importance).toBe("mandatory");
    expect(registrar.skipped).toBeNull();
  });

  it("keeps a newsletter or event that's about one of your classes, or comes from Canvas", () => {
    expect(filtered("chem@illinois.edu", "CHEM 202 newsletter", "Exam 2 review session Thursday.").importance).toBe("mandatory");
    expect(filtered("Canvas <notifications@instructure.com>", "Announcement: lab moved", "Unsubscribe from these notifications").importance).toBe("useful");
  });

  it("still keeps class mail and campus announcements, office hours, and schedule changes", () => {
    expect(filtered("ta@illinois.edu", "Office hours moved to Room 101").importance).toBe("useful");
    expect(filtered("prof@illinois.edu", "Class cancelled tomorrow").importance).toBe("useful");
    expect(filtered("ta@gmail.com", "MATH 231 worksheet answers").importance).toBe("useful");
  });

  it("doesn't read 'due to' as a deadline", () => {
    const result = filtered("prof@illinois.edu", "MATH 231 lecture recording", "Posted late due to a server problem.");
    expect(result.importance).toBe("useful");
  });

  it("doesn't count a reminder from outside school", () => {
    const result = filtered("Shop <deals@store.com>", "Reminder: your cart is waiting");
    expect(result.importance).toBeNull();
    expect(result.skipped).toBeNull();
  });
});

describe("how many each section shows", () => {
  const items = Array.from({ length: 14 }, (_, index) => index);

  it("shows the newest few until you ask for the rest", () => {
    expect(SECTION_LIMIT).toBe(10);
    expect(shownInSection(items, false)).toEqual({ shown: items.slice(0, 10), more: 4 });
    expect(shownInSection(items, true)).toEqual({ shown: items, more: 0 });
    expect(shownInSection(items.slice(0, 3), false)).toEqual({ shown: [0, 1, 2], more: 0 });
  });
});

describe("edge cases for the stricter rules", () => {
  const classify = (from: string, subject: string, snippet = "") => classifyEmail(email(from, subject, snippet), COURSES);

  it("keeps an email that says it's required or needs action, even if it also reads like an event", () => {
    expect(classify("training@illinois.edu", "Required: sexual misconduct prevention training", "Join us online. Complete by November 15.").importance).toBe("mandatory");
    expect(classify("housing@illinois.edu", "Action needed: confirm your housing", "You're invited to choose a room.").importance).toBe("mandatory");
  });

  it("still finds a real deadline after a 'due to'", () => {
    expect(classify("prof@illinois.edu", "Lab report", "Moved due to the holiday; now due Friday.").importance).toBe("mandatory");
  });

  it("keeps a class review session or posted grades from school", () => {
    expect(classify("ta@illinois.edu", "Join us for the CHEM 202 review session").importance).toBe("useful");
    expect(classify("registrar@illinois.edu", "Midterm grades are posted").importance).toBe("mandatory");
    expect(classify("dept@illinois.edu", "Grades released for fall advising", "").importance).toBe("useful");
  });

  it("leaves personal mail that isn't about school out without listing it as filtered", () => {
    expect(classify("friend@gmail.com", "Dinner Friday?")).toEqual({ importance: null, reasons: [], skipped: null });
  });

  it("lists a skipped Illinois email under Filtered out with a reason, and keeps it out of the sections", () => {
    const result = classify("Illini Union Board <iub@illinois.edu>", "Monthly update: events this week");
    expect(result.importance).toBeNull();
    expect(result.skipped).not.toBeNull();
  });
});

describe("replies to emails you sent", () => {
  const SENT_THREADS = new Set(["thread-asked-prof", "thread-asked-friend"]);
  const reply = (from: string, subject: string, threadId: string, snippet = "", sentByYou = false) =>
    classifyEmail({ ...email(from, subject, snippet), threadId, sentByYou }, COURSES, SENT_THREADS);

  it("shows a reply to something you sent, with the reason", () => {
    const professor = reply("Prof. Lee <lee@illinois.edu>", "Re: Question about office hours", "thread-asked-prof", "Sure, come by at 3.");
    expect(professor.importance).toBe("useful");
    expect(professor.reasons).toContain("is a reply to an email you sent");
  });

  it("counts a reply from anyone, and never filters it out as a newsletter", () => {
    expect(reply("friend@gmail.com", "Re: notes", "thread-asked-friend", "Here you go").importance).toBe("useful");
    const newsletterish = reply("club@illinois.edu", "Re: joining", "thread-asked-friend", "Join us Friday! Unsubscribe anytime.");
    expect(newsletterish.importance).toBe("useful");
    expect(newsletterish.skipped).toBeNull();
  });

  it("puts a reply in Mandatory when it also says something is due", () => {
    expect(reply("ta@illinois.edu", "Re: extension", "thread-asked-prof", "Your extension is approved; it's due Monday.").importance).toBe("mandatory");
  });

  it("doesn't count emails in conversations you never wrote in, or your own sent emails", () => {
    // Not a "Re:" and not a conversation you wrote in. (A "Re:" from a person counts on its own.)
    expect(reply("friend@gmail.com", "Party Saturday", "thread-someone-else").importance).toBeNull();
    expect(reply("Ryan <ryan@illinois.edu>", "Question about office hours", "thread-asked-prof", "Is it at 3?", true)).toEqual({ importance: null, reasons: [], skipped: null });
  });
});

describe("replies Gmail can't connect to you", () => {
  it("counts a reply from your advisor forwarded from your Illinois account, by its Re: subject", () => {
    // Ryan wrote from his Illinois account, so Gmail never saw his email and the reply's
    // conversation isn't one he sent in. It was filtered as "isn't about your classes".
    const advisor = classifyEmail(email("Jordan Advisor <jadvisor@illinois.edu>", "Re: Spring schedule", "Your plan looks good. Let's meet Tuesday."), COURSES);
    expect(advisor.importance).toBe("useful");
    expect(advisor.reasons).toContain("is a reply to an email you sent");
    expect(advisor.skipped).toBeNull();
    expect(classifyEmail(email("advisor@illinois.edu", "RE: course plan"), COURSES).importance).toBe("useful");
  });

  it("doesn't count a Re: from a no-reply or mailing-list address", () => {
    expect(classifyEmail(email("no-reply@illinois.edu", "Re: your request"), COURSES).importance).toBeNull();
    expect(classifyEmail(email("Campus News <announce@lists.illinois.edu>", "Re: weekly digest"), COURSES).importance).toBeNull();
  });
});
