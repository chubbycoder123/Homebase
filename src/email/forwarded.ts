// Forwarded emails (like Illinois mail forwarded to Gmail) start with the original email's
// sent details ("From: … Sent: … To: … Subject: …"). This finds the original sender and the
// actual message so the app can show those instead.

const FORWARD_PREFIX = /^\s*(?:(?:fw|fwd)\s*:\s*)+/i;
const HEADER_LINE = /^\s*\*?(from|sent|date|to|cc|bcc|subject|on behalf of|reply-to)\s*:\*?/i;
const DIVIDER_LINE = /^\s*(?:_{5,}|-{5,}|-+\s*(?:forwarded message|original message)\s*-+)\s*$/i;
const DESCRIPTION_CHARACTERS = 300;

export interface Unwrapped {
  from: string | null;
  subject: string;
  text: string;
}

export function isForwardedSubject(subject: string): boolean {
  return FORWARD_PREFIX.test(subject);
}

export function stripForwardPrefix(subject: string): string {
  return subject.replace(FORWARD_PREFIX, "").trim() || subject;
}

// Shortens the message to a readable preview on whole words.
export function describe(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= DESCRIPTION_CHARACTERS) {
    return flat;
  }
  const cut = flat.slice(0, DESCRIPTION_CHARACTERS);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

// Takes the plain text of an email body. If it contains a forwarded-message header block,
// returns the original sender and the text after the block.
export function unwrapForwarded(body: string, subject: string): Unwrapped {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => /^\s*\*?from\s*:/i.test(line));
  // A header block is a run of "From:/Sent:/To:/Subject:" lines near the top.
  if (start < 0 || start > 15 || lines.slice(0, start).some((line) => line.trim() && !DIVIDER_LINE.test(line))) {
    return { from: null, subject: stripForwardPrefix(subject), text: body.trim() };
  }
  let end = start;
  let from: string | null = null;
  let originalSubject: string | null = null;
  // Header lines, plus indented lines that continue a long header (like a long To: list).
  while (end < lines.length && (HEADER_LINE.test(lines[end]) || (end > start && /^\s+\S/.test(lines[end])))) {
    const header = /^\s*\*?([a-z -]+?)\s*:\*?\s*(.*)$/i.exec(lines[end]);
    if (header?.[1].toLowerCase() === "from" && from === null) {
      // Outlook writes "From: list <list@x.org> On Behalf Of Real Person <real@x.edu>".
      const onBehalf = /on behalf of\s*(.+)$/i.exec(header[2]);
      from = (onBehalf ? onBehalf[1] : header[2]).trim();
    }
    if (header?.[1].toLowerCase() === "subject") {
      originalSubject = header[2].trim();
    }
    end++;
  }
  return {
    from,
    subject: originalSubject || stripForwardPrefix(subject),
    text: lines.slice(end).join("\n").trim(),
  };
}
