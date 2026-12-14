// Decides whether an email is important, using rules rather than guesses, so every label comes
// with the reasons behind it. School mail that's left out says why, so nothing is hidden silently.

export type Importance = "mandatory" | "useful";

export interface EmailSummary {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  date: Date;
  link: string;
  threadId?: string; // the Gmail conversation it belongs to
  sentByYou?: boolean;
}

export interface Classification {
  importance: Importance | null;
  reasons: string[];
  // Why a school email was left out, so the Email tab can list it under "Filtered out".
  skipped: string | null;
}

const MANDATORY_PATTERNS: [RegExp, string][] = [
  [/\b(mandatory|required|requirement)\b/i, "says it's required"],
  [/\baction (is )?(required|needed)\b/i, "asks you to take action"],
  [/\b(you )?must\b/i, "says you must do something"],
  // "Due to the weather" isn't a deadline.
  [/\b(due|deadline)\b(?! to\b)/i, "mentions a deadline"],
  [/\b(exam|midterm|final|quiz)(zes)?\b/i, "mentions an exam or quiz"],
  [/\battendance\b/i, "mentions attendance"],
  [/\b(register|registration|sign[- ]?up)\b.*\b(by|before|closes)\b/i, "has a sign-up deadline"],
];

const USEFUL_PATTERNS: [RegExp, string][] = [
  [/\bannouncement\b/i, "is an announcement"],
  [/\boffice hours?\b/i, "mentions office hours"],
  [/\b(cancel(l)?ed|rescheduled|postponed|moved to|room change|location change)\b/i, "reports a schedule change"],
  [/\b(grades?|scores?)\b.*\b(posted|released|available)\b/i, "says grades were posted"],
  [/\b(review session|study session|reminder)\b/i, "is a reminder or review session"],
];

// The strongest signs, the same words as the first two mandatory rules.
const REQUIRED_PATTERNS = MANDATORY_PATTERNS.slice(0, 2).map(([pattern]) => pattern);

const CANVAS_SENDER = /@instructure\.com\b/i;
const REPLY_SUBJECT = /^\s*re\s*:/i;
// Addresses no person answers from: no-reply senders, notifications, and mailing lists.
const AUTOMATED_SENDER = /no-?reply|do-?not-?reply|notifications?@|mailer-daemon|listserv|@lists?\.|announce/i;
const ILLINOIS_SENDER = /@(\w+\.)*illinois\.edu\b/i;

// Signs of a newsletter or campus event rather than something you have to do.
const BULK_PATTERNS: RegExp[] = [
  /\bnews ?letter\b/i,
  /\bdigest\b/i,
  /\bunsubscribe\b/i,
  /\bcelebrat(e|es|ed|ing|ion|ions)\b/i,
  /\bjoin us\b/i,
  /\bsave the date\b/i,
  /\bwebinar\b/i,
  /\b(weekly|monthly) (update|roundup|news)\b/i,
  /\byou('re| are) invited\b/i,
  /\bfree (food|pizza|t-?shirts?)\b/i,
  /\b(festival|giveaway|homecoming)\b/i,
];

const NOT_IMPORTANT: Classification = { importance: null, reasons: [], skipped: null };

function skip(reason: string): Classification {
  return { importance: null, reasons: [], skipped: reason };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// "MATH 231" also matches "MATH231" and "math 231".
function coursePattern(course: string): RegExp | null {
  const match = /^([A-Z]+)\s+(\d+[A-Z]?)$/i.exec(course.trim());
  return match ? new RegExp(`\\b${escapeRegExp(match[1])}\\s?${escapeRegExp(match[2])}\\b`, "i") : null;
}

// sentThreads are the conversations you've sent an email in, so replies to you always count.
export function classifyEmail(
  email: Pick<EmailSummary, "from" | "subject" | "snippet" | "threadId" | "sentByYou">,
  courses: string[],
  sentThreads: ReadonlySet<string> = new Set(),
): Classification {
  // Your own emails are never shown as important.
  if (email.sentByYou) return NOT_IMPORTANT;
  const text = `${email.subject}\n${email.snippet}`;
  const fromCanvas = CANVAS_SENDER.test(email.from);
  const fromIllinois = ILLINOIS_SENDER.test(email.from);
  const courseReasons = courses.filter((course) => coursePattern(course)?.test(text)).map((course) => `mentions ${course}`);
  // Gmail knows the conversations you wrote in from Gmail; a "Re:" from a person also counts, for
  // replies to emails you sent from another account (like Illinois mail forwarded to Gmail).
  const replyToYou = (email.threadId !== undefined && sentThreads.has(email.threadId)) || (REPLY_SUBJECT.test(email.subject) && !AUTOMATED_SENDER.test(email.from));
  const senderReasons = [
    ...(replyToYou ? ["is a reply to an email you sent"] : []),
    ...(fromCanvas ? ["is a Canvas notification"] : []),
    ...(fromIllinois ? ["is from an @illinois.edu address"] : []),
  ];
  const mandatory = MANDATORY_PATTERNS.filter(([pattern]) => pattern.test(text)).map(([, reason]) => reason);
  const useful = USEFUL_PATTERNS.filter(([pattern]) => pattern.test(text)).map(([, reason]) => reason);

  // About one of your classes, from Canvas, or a reply to you: always kept, even if it reads like a
  // newsletter.
  const alwaysKept = fromCanvas || replyToYou || courseReasons.length > 0;
  // "Required" or "action needed" is never dropped as a newsletter: it's what you can't miss.
  const saysRequired = REQUIRED_PATTERNS.some((pattern) => pattern.test(text));
  if (!alwaysKept && !saysRequired && BULK_PATTERNS.some((pattern) => pattern.test(text))) {
    return fromIllinois || mandatory.length > 0 || useful.length > 0 ? skip("looks like a newsletter or campus event") : NOT_IMPORTANT;
  }
  // Deadline words show up in plenty of ads, so "mandatory" also needs a sign the email is about
  // school: an Illinois address counts here, so university deadlines aren't missed.
  const reasons = [...senderReasons, ...useful, ...courseReasons];
  if (mandatory.length > 0 && (alwaysKept || fromIllinois)) {
    return { importance: "mandatory", reasons: [...mandatory, ...reasons], skipped: null };
  }
  // Useful info needs more than an Illinois address: your classes, or a useful sign from school.
  if (alwaysKept || (fromIllinois && useful.length > 0)) {
    return { importance: "useful", reasons, skipped: null };
  }
  return fromIllinois ? skip("is from Illinois but isn't about your classes") : NOT_IMPORTANT;
}

// Each section shows its newest few, with the rest behind "Show more".
export const SECTION_LIMIT = 10;

export function shownInSection<T>(items: T[], showAll: boolean): { shown: T[]; more: number } {
  if (showAll || items.length <= SECTION_LIMIT) return { shown: items, more: 0 };
  return { shown: items.slice(0, SECTION_LIMIT), more: items.length - SECTION_LIMIT };
}
