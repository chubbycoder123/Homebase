// Finds exam dates mentioned in emails ("Midterm 2 is on Tuesday, Oct 20 at 7 PM") so the
// app can offer to add them to Big events.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const EXAM = /\b(midterm(?:\s+(?:exam\s+)?\d+)?|final exam|exam(?:\s+\d+)?|(?:hour\s+)?test\s+\d+)\b/i;
const MONTH_DAY = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i;
const NUMERIC_DATE = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/;
const TIME = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\b/i;

export interface EmailExam {
  // Stable for the same email and exam, so a dismissed suggestion stays dismissed.
  id: string;
  title: string;
  day: string; // YYYY-MM-DD
  time: string; // HH:MM or ""
  course: string;
  emailId: string;
  emailSubject: string;
}

interface EmailText {
  id: string;
  subject: string;
  snippet: string;
  date: Date;
}

const pad = (n: number) => String(n).padStart(2, "0");

function titleCase(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Dates without a year are in the year the email was sent, unless that would put them months
// before it (an email from December about "Jan 15" means next January).
function resolveDate(month: number, day: number, year: number | null, sent: Date): Date | null {
  const guessYear = year ?? sent.getFullYear();
  let date = new Date(guessYear, month, day);
  if (year === null && date.getTime() < sent.getTime() - 90 * 24 * 60 * 60 * 1000) {
    date = new Date(guessYear + 1, month, day);
  }
  return date.getMonth() === month && date.getDate() === day ? date : null;
}

export function findDate(sentence: string, sent: Date): Date | null {
  const named = MONTH_DAY.exec(sentence);
  if (named) {
    return resolveDate(MONTHS.indexOf(named[1].slice(0, 3).toLowerCase()), Number(named[2]), null, sent);
  }
  const numeric = NUMERIC_DATE.exec(sentence);
  if (numeric) {
    const year = numeric[3] ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]) : null;
    return resolveDate(Number(numeric[1]) - 1, Number(numeric[2]), year, sent);
  }
  return null;
}

export function findTime(sentence: string): string {
  const match = TIME.exec(sentence);
  if (!match) {
    return "";
  }
  let hour = Number(match[1]) % 12;
  if (match[3].toLowerCase() === "p") hour += 12;
  const minute = Number(match[2] ?? 0);
  return hour < 24 && minute < 60 ? `${pad(hour)}:${pad(minute)}` : "";
}

// courses are the readable class names ("MATH 231"), used to tag which class an exam is for.
export function examsFromEmails(emails: EmailText[], courses: string[], now: Date): EmailExam[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const found = new Map<string, EmailExam>();
  for (const email of emails) {
    const text = `${email.subject}. ${email.snippet}`;
    const course =
      courses.find((name) => {
        const [subject, number] = name.split(" ");
        return number !== undefined && new RegExp(`\\b${subject}\\s?${number}\\b`, "i").test(text);
      }) ?? "";
    for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
      const exam = EXAM.exec(sentence);
      const date = exam && findDate(sentence, email.date);
      if (!exam || !date || date.getTime() < startOfToday) continue;
      const title = titleCase(exam[1]);
      const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
      const id = `email:${email.id}:${title.toLowerCase()}:${day}`;
      if (!found.has(id)) {
        found.set(id, { id, title: course ? `${course} ${title}` : title, day, time: findTime(sentence), course, emailId: email.id, emailSubject: email.subject });
      }
    }
  }
  return [...found.values()].sort((a, b) => a.day.localeCompare(b.day));
}
