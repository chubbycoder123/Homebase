// Turns an email into a filled-in Add assignment form: a name from the subject, the class if the
// email names one, and a due date if it mentions one ("due Friday", "due Oct 23 at 5 PM").

import { findDate, findTime } from "../events/fromEmail";

export interface AssignmentDraft {
  title: string;
  course: string;
  day: string; // YYYY-MM-DD, or "" if no date was found
  time: string; // HH:MM, or ""
  url: string;
  // Where it came from, shown on the form.
  source: string;
}

interface EmailText {
  subject: string;
  snippet: string;
  date: Date;
  link: string;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY = /\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\b/i;
const pad = (n: number) => String(n).padStart(2, "0");

// "Re: Fwd: [CHEM 202] Lab report due Friday" → "Lab report due Friday"
export function cleanSubject(subject: string): string {
  let title = subject.trim();
  for (;;) {
    const next = title.replace(/^(re|fwd?|fw)\s*:\s*/i, "").replace(/^\[[^\]]*\]\s*/, "");
    if (next === title) break;
    title = next;
  }
  return title || subject.trim();
}

// The next date (after the day the email was sent) that falls on the named weekday.
function nextWeekday(name: string, sent: Date): Date {
  const target = WEEKDAYS.findIndex((day) => day.startsWith(name.toLowerCase().slice(0, 3)));
  const ahead = ((target - sent.getDay() + 7) % 7) || 7;
  return new Date(sent.getFullYear(), sent.getMonth(), sent.getDate() + ahead);
}

function dueIn(sentence: string, sent: Date): { date: Date; time: string } | null {
  const date = findDate(sentence, sent) ?? (WEEKDAY.test(sentence) ? nextWeekday(WEEKDAY.exec(sentence)![1], sent) : null);
  return date ? { date, time: findTime(sentence) } : null;
}

export function draftFromEmail(email: EmailText, courses: string[]): AssignmentDraft {
  const text = `${email.subject}. ${email.snippet}`;
  const course =
    courses.find((name) => {
      const [subject, number] = name.split(" ");
      return number !== undefined && new RegExp(`\\b${subject}\\s?${number}\\b`, "i").test(text);
    }) ?? "";
  // A sentence that says "due" is the best place to look for the date.
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  const dueSentences = sentences.filter((sentence) => /\b(due|deadline|submit|turn in)\b/i.test(sentence));
  const found = dueSentences.map((sentence) => dueIn(sentence, email.date)).find((result) => result !== null) ?? null;
  return {
    title: cleanSubject(email.subject).slice(0, 120),
    course,
    day: found ? `${found.date.getFullYear()}-${pad(found.date.getMonth() + 1)}-${pad(found.date.getDate())}` : "",
    time: found?.time ?? "",
    url: email.link,
    source: email.subject,
  };
}
