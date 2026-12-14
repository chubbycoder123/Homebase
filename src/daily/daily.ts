// A daily to-do list: every task repeats each day, and check-offs only count for the day
// they were made, so each morning the whole list comes back unchecked.

export interface DailyTask {
  id: string;
  text: string;
}

export interface DailyList {
  tasks: DailyTask[];
  // Which day the check-offs belong to, as YYYY-MM-DD in local time.
  doneDate: string;
  doneIds: string[];
}

export const EMPTY_DAILY_LIST: DailyList = { tasks: [], doneDate: "", doneIds: [] };
export const MAX_TASK_LENGTH = 120;

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The ids checked off today. Check-offs from an earlier day don't count.
export function doneToday(list: DailyList, today: Date): Set<string> {
  return new Set(list.doneDate === dayKey(today) ? list.doneIds : []);
}

export function toggleTask(list: DailyList, id: string, today: Date): DailyList {
  const done = doneToday(list, today);
  if (!done.delete(id)) {
    done.add(id);
  }
  return { ...list, doneDate: dayKey(today), doneIds: [...done] };
}

export function taskProblem(text: string, list: DailyList): string | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return "Type a task first.";
  }
  if (trimmed.length > MAX_TASK_LENGTH) {
    return `Keep it under ${MAX_TASK_LENGTH} characters.`;
  }
  if (list.tasks.some((task) => task.text.toLowerCase() === trimmed.toLowerCase())) {
    return "That task is already on your list.";
  }
  return null;
}

export function addTask(list: DailyList, text: string, id: string): DailyList {
  return { ...list, tasks: [...list.tasks, { id, text: text.trim() }] };
}

// Moves a task to a new spot in the list (the order the user does them in).
export function moveTask(list: DailyList, id: string, toIndex: number): DailyList {
  const task = list.tasks.find((t) => t.id === id);
  if (!task) return list;
  const tasks = list.tasks.filter((t) => t.id !== id);
  tasks.splice(Math.max(0, Math.min(tasks.length, toIndex)), 0, task);
  return { ...list, tasks };
}

export function removeTask(list: DailyList, id: string): DailyList {
  return { ...list, tasks: list.tasks.filter((task) => task.id !== id), doneIds: list.doneIds.filter((doneId) => doneId !== id) };
}

export function isDailyTask(value: unknown): value is DailyTask {
  const task = value as Partial<DailyTask> | null;
  return typeof task?.id === "string" && typeof task.text === "string";
}

export function isDailyList(value: unknown): value is DailyList {
  const list = value as Partial<DailyList> | null;
  return (
    Array.isArray(list?.tasks) &&
    list.tasks.every(isDailyTask) &&
    typeof list.doneDate === "string" &&
    Array.isArray(list.doneIds) &&
    list.doneIds.every((id) => typeof id === "string")
  );
}
