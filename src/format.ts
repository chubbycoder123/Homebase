const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

// "1 card", "2 cards", "3 classes".
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;
}

export function formatDateTime(date: Date, allDay: boolean): string {
  return allDay ? dateFormat.format(date) : `${dateFormat.format(date)} · ${timeFormat.format(date)}`;
}

// Counts calendar days, so something due tonight is "today" even if it's 10 hours away.
export function relativeDay(due: Date, now: Date): string {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(due) - startOfDay(now)) / (24 * 60 * 60 * 1000));
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

// Short, friendly times for recent things: "just now", "25m ago", "3h ago", "Yesterday", then the date.
export function timeAgo(date: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 12 * 60) return `${Math.floor(minutes / 60)}h ago`;
  const day = relativeDay(date, now);
  if (day === "today") return `${Math.floor(minutes / 60)}h ago`;
  if (day === "yesterday") return "Yesterday";
  return dateFormat.format(date);
}
