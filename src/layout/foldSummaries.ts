// The one line a folded section shows, so you can tell what's inside without opening it.

import type { DailyList } from "../daily/daily";
import { doneToday } from "../daily/daily";
import type { BigEvent } from "../events/bigEvents";
import type { BlockingSettings } from "../focus/blocking";
import type { FocusStats } from "../focus/stats";
import type { ClassTime } from "../schedule/schedule";
import type { StudyPlan } from "../study/plan";
import { sessionsOn } from "../study/plan";
import { classesOn } from "../schedule/schedule";
import { plural } from "../format";

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

// Today's study-plan sessions count as tasks too.
export function dailySummary(list: DailyList, classTimes: ClassTime[], now: Date, studyPlans: StudyPlan[] = []): string {
  const sessions = sessionsOn(studyPlans, now);
  const total = list.tasks.length + sessions.length;
  const done = doneToday(list, now);
  const left = list.tasks.filter((task) => !done.has(task.id)).length + sessions.filter((session) => !session.done).length;
  const tasks = total === 0 ? "No daily tasks yet" : left === 0 ? `All ${total} done today` : `${left} of ${total} left today`;
  const classes = classesOn(classTimes, now).length;
  return classes > 0 ? `${tasks} · ${plural(classes, "class")} today` : tasks;
}

export function eventsSummary(events: BigEvent[]): string {
  if (events.length === 0) return "Nothing coming up";
  const next = [...events].sort((a, b) => a.date.getTime() - b.date.getTime())[0];
  return `${events.length} coming up · next: ${next.title}, ${dayFormat.format(next.date)}`;
}

export function scheduleSummary(classTimes: ClassTime[], now: Date): string {
  if (classTimes.length === 0) return "No classes added yet";
  return `${plural(classTimes.length, "class")} · ${classesOn(classTimes, now).length} today`;
}

export function statsSummary(stats: FocusStats): string {
  const today = stats.todayMinutes > 0 ? `${stats.todayMinutes} min today` : "No focus time yet today";
  return stats.streak > 1 ? `${today} · ${stats.streak}-day streak` : today;
}

export function blockedSummary(blocking: BlockingSettings): string {
  if (blocking.sites.length === 0) return "No sites yet";
  return blocking.enabled ? `${plural(blocking.sites.length, "site")} blocked during focus` : `${plural(blocking.sites.length, "site")} · blocking is off`;
}
