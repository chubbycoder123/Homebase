import { describe, expect, it } from "vitest";
import type { DailyList } from "./daily";
import { addTask, dayKey, doneToday, EMPTY_DAILY_LIST, isDailyList, moveTask, removeTask, taskProblem, toggleTask } from "./daily";

const MONDAY_MORNING = new Date(2026, 9, 12, 8, 0);
const MONDAY_NIGHT = new Date(2026, 9, 12, 23, 59);
const TUESDAY = new Date(2026, 9, 13, 0, 1);

function listWith(...texts: string[]): DailyList {
  return texts.reduce((list, text, index) => addTask(list, text, `t${index}`), EMPTY_DAILY_LIST);
}

describe("daily to-do list", () => {
  it("keeps check-offs for the rest of the day", () => {
    const list = toggleTask(listWith("Gym", "Review notes"), "t0", MONDAY_MORNING);
    expect([...doneToday(list, MONDAY_NIGHT)]).toEqual(["t0"]);
  });

  it("brings every task back unchecked the next day", () => {
    const list = toggleTask(toggleTask(listWith("Gym", "Review notes"), "t0", MONDAY_MORNING), "t1", MONDAY_MORNING);
    expect(doneToday(list, TUESDAY).size).toBe(0);
    expect(list.tasks.map((task) => task.text)).toEqual(["Gym", "Review notes"]);
  });

  it("starts a new day's check-offs fresh instead of mixing in yesterday's", () => {
    const monday = toggleTask(toggleTask(listWith("Gym", "Review notes"), "t0", MONDAY_MORNING), "t1", MONDAY_MORNING);
    const tuesday = toggleTask(monday, "t1", TUESDAY);
    expect([...doneToday(tuesday, TUESDAY)]).toEqual(["t1"]);
  });

  it("unchecks a task when it's toggled again", () => {
    const list = toggleTask(toggleTask(listWith("Gym"), "t0", MONDAY_MORNING), "t0", MONDAY_MORNING);
    expect(doneToday(list, MONDAY_MORNING).size).toBe(0);
  });

  it("moves a task to a new spot and keeps today's check-offs", () => {
    const list = toggleTask(listWith("Gym", "Read", "Review notes"), "t2", MONDAY_MORNING);
    const moved = moveTask(list, "t2", 0);
    expect(moved.tasks.map((task) => task.text)).toEqual(["Review notes", "Gym", "Read"]);
    expect([...doneToday(moved, MONDAY_MORNING)]).toEqual(["t2"]);
  });

  it("removes a task and its check-off", () => {
    const list = removeTask(toggleTask(listWith("Gym", "Read"), "t0", MONDAY_MORNING), "t0");
    expect(list.tasks.map((task) => task.text)).toEqual(["Read"]);
    expect(doneToday(list, MONDAY_MORNING).size).toBe(0);
  });

  it("rejects empty, too long, and duplicate tasks", () => {
    const list = listWith("Gym");
    expect(taskProblem("   ", list)).toBe("Type a task first.");
    expect(taskProblem("x".repeat(121), list)).toContain("under 120");
    expect(taskProblem(" gym ", list)).toContain("already");
    expect(taskProblem("Read", list)).toBeNull();
  });

  it("uses local dates and rejects damaged saved data", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
    expect(isDailyList(listWith("Gym"))).toBe(true);
    expect(isDailyList({ tasks: [{ text: "Gym" }], doneDate: "", doneIds: [] })).toBe(false);
  });
});
