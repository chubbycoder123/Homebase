import { describe, expect, it } from "vitest";
import { examsFromEmails } from "./fromEmail";

const NOW = new Date(2026, 9, 12, 15, 0);
const COURSES = ["MATH 231", "CHEM 202", "LAS 122"];

function email(id: string, subject: string, snippet: string, date = new Date(2026, 9, 12, 9, 0)) {
  return { id, subject, snippet, date };
}

describe("examsFromEmails", () => {
  it("finds an exam with its date, time, and class", () => {
    const found = examsFromEmails([email("m1", "MATH 231 announcement", "Reminder: Midterm 2 is on Tuesday, Oct 20 at 7:00 PM in Lincoln Hall.")], COURSES, NOW);
    expect(found).toEqual([
      { id: "email:m1:midterm 2:2026-10-20", title: "MATH 231 Midterm 2", day: "2026-10-20", time: "19:00", course: "MATH 231", emailId: "m1", emailSubject: "MATH 231 announcement" },
    ]);
  });

  it("reads numeric dates and times like 7pm", () => {
    const [exam] = examsFromEmails([email("c1", "CHEM 202", "Exam 2 will be 11/3 from 7pm to 8:30pm.")], COURSES, NOW);
    expect([exam.title, exam.day, exam.time]).toEqual(["CHEM 202 Exam 2", "2026-11-03", "19:00"]);
  });

  it("puts a January exam mentioned in December in the next year", () => {
    const [exam] = examsFromEmails([email("d1", "Schedule", "The final exam is Jan 15.", new Date(2026, 11, 1))], [], new Date(2026, 11, 2));
    expect(exam.day).toBe("2027-01-15");
  });

  it("ignores exams without a date, dates without an exam, and exams already over", () => {
    const found = examsFromEmails(
      [
        email("a", "Study tips", "Start reviewing for the midterm early."),
        email("b", "Office hours", "Office hours move to Oct 20 at 3pm."),
        email("c", "Grades", "Midterm 1 from Oct 1 has been graded."),
      ],
      COURSES,
      NOW,
    );
    expect(found).toEqual([]);
  });

  it("suggests each exam once even if the email repeats it", () => {
    const found = examsFromEmails([email("r", "Midterm 2 on Oct 20", "Midterm 2 is Oct 20. Bring a pencil.")], COURSES, NOW);
    expect(found).toHaveLength(1);
  });
});
