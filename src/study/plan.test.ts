import { describe, expect, it } from "vitest";
import type { BigEvent } from "../events/bigEvents";
import type { Deck } from "./decks";
import { currentPlans, decksForCourse, makePlan, planDays, sanitizePlans, sessionsOn, toggleSession } from "./plan";

const now = new Date(2026, 9, 16, 10); // Fri Oct 16
const midterm: BigEvent = { id: "e1", title: "CHEM 202 Midterm", date: new Date(2026, 9, 26, 19), hasTime: true, kind: "exam", course: "CHEM 202", fromCanvas: false };
const deck = (name: string, cards: number): Deck => ({ id: name, name, createdAt: 0, cards: Array.from({ length: cards }, (_, i) => ({ term: `t${i}`, definition: "d" })) });

describe("planDays", () => {
  it("spreads sessions over the days before the exam, skipping days already past", () => {
    // The exam is 10 days out, so the 14-days-before session is skipped.
    expect(planDays(midterm.date, now)).toEqual(["2026-10-16", "2026-10-19", "2026-10-21", "2026-10-23", "2026-10-24", "2026-10-25"]);
    expect(planDays(new Date(2026, 9, 16), now)).toEqual([]);
  });
});

describe("makePlan and sessions", () => {
  const decks = [deck("CHEM 202 notes", 20), deck("chem202 ch 5", 4), deck("MATH 231 notes", 9)];

  it("uses the class's decks and shows the day's session in the Today list", () => {
    expect(decksForCourse(decks, "CHEM 202").map((d) => d.name)).toEqual(["CHEM 202 notes", "chem202 ch 5"]);
    const plan = makePlan(midterm, decks, now, "p1");
    expect(plan.cardCount).toBe(24);
    const [session] = sessionsOn([plan], now);
    expect(session.text).toBe("Review CHEM 202 notes + chem202 ch 5 (24 cards) · CHEM 202 Midterm in 10 days");
    expect(sessionsOn([plan], new Date(2026, 9, 25))[0].text).toBe("Final review: CHEM 202 notes + chem202 ch 5 (24 cards), then take a quiz · CHEM 202 Midterm tomorrow");
    expect(sessionsOn([plan], new Date(2026, 9, 17))).toEqual([]);
  });

  it("says to study even without flashcards, and checks off one day at a time", () => {
    const plan = makePlan(midterm, [], now, "p1");
    expect(sessionsOn([plan], now)[0].text).toBe("Study for CHEM 202 Midterm · in 10 days");
    const checked = toggleSession(plan, now);
    expect(sessionsOn([checked], now)[0].done).toBe(true);
    expect(sessionsOn([checked], new Date(2026, 9, 19))[0].done).toBe(false);
    expect(toggleSession(checked, now).doneDays).toEqual([]);
  });

  it("drops plans once the exam has passed, and broken saved plans", () => {
    const plan = makePlan(midterm, decks, now, "p1");
    expect(currentPlans([plan], new Date(2026, 9, 26, 20))).toHaveLength(1);
    expect(currentPlans([plan], new Date(2026, 9, 27))).toHaveLength(0);
    expect(sanitizePlans([plan, { id: "x" }, null])).toEqual([plan]);
  });
});
