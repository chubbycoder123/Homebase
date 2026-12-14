// A small parser for the parts of iCalendar (.ics) files that Canvas feeds use.

export interface CalendarEvent {
  uid: string;
  summary: string;
  start: Date;
  allDay: boolean;
  url?: string;
}

// Long lines in .ics files are "folded": continued on the next line, which starts with a space or tab.
function unfoldLines(text: string): string[] {
  return text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

function unescapeText(value: string): string {
  return value.replace(/\\([\\,;nN])/g, (_, ch: string) => (ch === "n" || ch === "N" ? "\n" : ch));
}

// Parses "20260906" (a whole day) or "20260908T220000Z" (an exact time in UTC).
// A date with no time means "due that day", so it becomes 11:59 PM local time.
export function parseIcsDate(value: string): { date: Date; allDay: boolean } | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second, utc] = match;
  const y = Number(year);
  const m = Number(month) - 1;
  const d = Number(day);
  if (hour === undefined) {
    return { date: new Date(y, m, d, 23, 59), allDay: true };
  }
  const time = [Number(hour), Number(minute), Number(second)] as const;
  const date = utc ? new Date(Date.UTC(y, m, d, ...time)) : new Date(y, m, d, ...time);
  return { date, allDay: false };
}

export function parseIcs(text: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  let current: Partial<CalendarEvent> | null = null;

  for (const line of unfoldLines(text)) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current?.uid && current.summary !== undefined && current.start) {
        events.push(current as CalendarEvent);
      }
      current = null;
      continue;
    }
    if (!current) {
      continue;
    }
    const colon = line.indexOf(":");
    if (colon < 0) {
      continue;
    }
    const name = line.slice(0, colon).split(";")[0].toUpperCase();
    const value = line.slice(colon + 1);
    if (name === "UID") {
      current.uid = value;
    } else if (name === "SUMMARY") {
      current.summary = unescapeText(value);
    } else if (name === "URL") {
      // Only real web links become clickable; anything else (like a javascript: link) is dropped.
      if (/^https?:\/\//i.test(value)) current.url = value;
    } else if (name === "DTSTART") {
      const parsed = parseIcsDate(value);
      if (parsed) {
        current.start = parsed.date;
        current.allDay = parsed.allDay;
      }
    }
  }
  return events;
}
