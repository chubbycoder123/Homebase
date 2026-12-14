// Study plans for exams: review sessions spread over the days before an exam, using that class's
// flashcard decks. Each day's session shows up in the Today list on the Assignments tab.

import type { BigEvent } from "../events/bigEvents";
import type { Deck } from "./decks";

export interface StudyPlan {
  id: string;
  eventId: string;
  examTitle: string;
  course: string;
  examDay: string; // YYYY-MM-DD
  deckNames: string[];
  cardCount: number;
  days: string[]; // YYYY-MM-DD, earliest first
  doneDays: string[];
}

export interface StudySession {
  plan: StudyPlan;
  text: string;
  done: boolean;
}

// Days before the exam to study on. Closer together near the exam, like spaced review.
export const SESSION_OFFSETS = [14, 10, 7, 5, 3, 2, 1];

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);
}

// The study days still ahead (today included) before an exam.
export function planDays(examDate: Date, now: Date): string[] {
  const today = dayKey(now);
  return SESSION_OFFSETS.map((offset) => dayKey(new Date(examDate.getFullYear(), examDate.getMonth(), examDate.getDate() - offset))).filter(
    (day) => day >= today,
  );
}

// "CHEM 202" matches decks named "CHEM 202 notes" or "chem202 midterm".
export function decksForCourse(decks: Deck[], course: string): Deck[] {
  if (!course) return [];
  const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  return decks.filter((deck) => squash(deck.name).includes(squash(course)));
}

export function makePlan(event: BigEvent, decks: Deck[], now: Date, id: string): StudyPlan {
  const matching = decksForCourse(decks, event.course);
  return {
    id,
    eventId: event.id,
    examTitle: event.title,
    course: event.course,
    examDay: dayKey(event.date),
    deckNames: matching.map((deck) => deck.name),
    cardCount: matching.reduce((sum, deck) => sum + deck.cards.length, 0),
    days: planDays(event.date, now),
    doneDays: [],
  };
}

function sessionText(plan: StudyPlan, day: string): string {
  const daysLeft = daysBetween(day, plan.examDay);
  const when = daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`;
  if (plan.deckNames.length === 0) return `Study for ${plan.examTitle} · ${when}`;
  const cards = `${plan.deckNames.join(" + ")} (${plan.cardCount} card${plan.cardCount === 1 ? "" : "s"})`;
  const last = day === plan.days[plan.days.length - 1];
  return `${last ? `Final review: ${cards}, then take a quiz` : `Review ${cards}`} · ${plan.examTitle} ${when}`;
}

// The sessions planned for a day, across every plan.
export function sessionsOn(plans: StudyPlan[], today: Date): StudySession[] {
  const day = dayKey(today);
  return plans.filter((plan) => plan.days.includes(day)).map((plan) => ({ plan, text: sessionText(plan, day), done: plan.doneDays.includes(day) }));
}

export function toggleSession(plan: StudyPlan, today: Date): StudyPlan {
  const day = dayKey(today);
  return { ...plan, doneDays: plan.doneDays.includes(day) ? plan.doneDays.filter((done) => done !== day) : [...plan.doneDays, day] };
}

// Plans for exams that have already happened are dropped.
export function currentPlans(plans: StudyPlan[], now: Date): StudyPlan[] {
  return plans.filter((plan) => plan.examDay >= dayKey(now));
}

export function sanitizePlans(raw: unknown): StudyPlan[] {
  if (!Array.isArray(raw)) return [];
  const isDay = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const isStrings = (value: unknown, check: (item: unknown) => boolean) => Array.isArray(value) && value.every(check);
  return raw.filter((item): item is StudyPlan => {
    const plan = item as Partial<StudyPlan> | null;
    return (
      typeof plan?.id === "string" &&
      typeof plan.eventId === "string" &&
      typeof plan.examTitle === "string" &&
      typeof plan.course === "string" &&
      isDay(plan.examDay) &&
      isStrings(plan.deckNames, (name) => typeof name === "string") &&
      typeof plan.cardCount === "number" &&
      isStrings(plan.days, isDay) &&
      isStrings(plan.doneDays, isDay)
    );
  });
}
