// Checking off assignments you've submitted on Canvas. Each one is checked off automatically only
// once, so if you uncheck it on purpose, the app leaves it unchecked.

export interface AutoMarkResult {
  doneIds: Set<string>;
  // Every assignment the app has ever checked off for you (saved, so it never does one twice).
  autoMarked: Set<string>;
  // The ones checked off this time, for the message.
  newlyMarked: string[];
}

export function autoMark(doneIds: Set<string>, autoMarked: Set<string>, submitted: string[], listedIds: Set<string>): AutoMarkResult {
  const nextDone = new Set(doneIds);
  const nextAuto = new Set(autoMarked);
  const newlyMarked: string[] = [];
  for (const id of submitted) {
    // Only assignments in your list, and never one the app already checked off before.
    if (!listedIds.has(id) || nextAuto.has(id)) continue;
    nextAuto.add(id);
    if (!nextDone.has(id)) {
      nextDone.add(id);
      newlyMarked.push(id);
    }
  }
  return { doneIds: nextDone, autoMarked: nextAuto, newlyMarked };
}
