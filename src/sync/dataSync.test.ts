import { describe, expect, it } from "vitest";
import { pullData, pushData } from "../../cloud/src/dataStore";
import { fakeStorage } from "../../cloud/src/fakeStorage";
import type { SyncBase, SyncDeps } from "./dataSync";
import { noteLocalChanges, syncOnce } from "./dataSync";

const KEYS = ["doneAssignmentIds", "stickyNotes", "canvasFeedUrl"] as const;

// One device: its own saved data and base, talking to the shared cloud store.
function device(cloud: ReturnType<typeof fakeStorage>, clock: { now: number }, saved: Record<string, string> = {}) {
  const storage = new Map(Object.entries(saved));
  let base: SyncBase | null = null;
  let busy = false;
  // Lets a test save something while the device waits on the cloud.
  let duringPull: (() => void) | null = null;
  const deps: SyncDeps = {
    keys: KEYS,
    read: (key) => storage.get(key) ?? null,
    write: (key, value) => (value === null ? storage.delete(key) : storage.set(key, value)),
    loadBase: () => base,
    saveBase: (next) => (base = structuredClone(next)),
    request: async <T,>(path: string, body: unknown) => {
      const { since, baseVersion, entries } = body as { since?: number; baseVersion?: number; entries?: unknown };
      if (path === "/data/pull") {
        const answer = await pullData(cloud, since);
        duringPull?.();
        duringPull = null;
        return answer as T;
      }
      return (await pushData(cloud, baseVersion, entries)) as T;
    },
    canApply: () => !busy,
    now: () => clock.now,
  };
  return {
    storage,
    sync: () => syncOnce(deps),
    save: (key: string, value: unknown) => {
      storage.set(key, JSON.stringify(value));
      noteLocalChanges(deps);
    },
    get: (key: string) => JSON.parse(storage.get(key) ?? "null") as unknown,
    setBusy: (value: boolean) => (busy = value),
    whilePulling: (action: () => void) => (duringPull = action),
  };
}

function setUp() {
  const cloud = fakeStorage();
  const clock = { now: 1000 };
  const laptop = device(cloud, clock, { doneAssignmentIds: '["hw1","hw2"]', canvasFeedUrl: "https://canvas.illinois.edu/feeds/calendars/user_a.ics" });
  const phone = device(cloud, clock);
  return { cloud, clock, laptop, phone };
}

describe("syncing the laptop and phone", () => {
  it("brings everything to a new phone, and check-offs both ways", async () => {
    const { clock, laptop, phone } = setUp();
    expect(await laptop.sync()).toEqual({ kind: "synced", incoming: [], sent: ["doneAssignmentIds", "canvasFeedUrl"] });
    expect(await phone.sync()).toEqual({ kind: "synced", incoming: ["doneAssignmentIds", "canvasFeedUrl"], sent: [] });
    expect(phone.storage.get("canvasFeedUrl")).toBe(laptop.storage.get("canvasFeedUrl"));

    clock.now = 2000;
    laptop.save("doneAssignmentIds", ["hw1", "hw2", "hw3"]);
    await laptop.sync();
    await phone.sync();
    expect(phone.get("doneAssignmentIds")).toEqual(["hw1", "hw2", "hw3"]);

    clock.now = 3000;
    phone.save("doneAssignmentIds", ["hw2", "hw3"]);
    await phone.sync();
    await laptop.sync();
    expect(laptop.get("doneAssignmentIds")).toEqual(["hw2", "hw3"]);
  });

  it("keeps both devices' changes when they saved before hearing from each other", async () => {
    const { clock, laptop, phone } = setUp();
    await laptop.sync();
    await phone.sync();
    clock.now = 2000;
    laptop.save("doneAssignmentIds", ["hw1", "hw2", "hw5"]);
    laptop.save("stickyNotes", [{ id: "n1", text: "from the laptop" }]);
    clock.now = 2500;
    phone.save("doneAssignmentIds", ["hw1", "hw2", "quiz3"]);
    phone.save("stickyNotes", [{ id: "n2", text: "from the phone" }]);

    await laptop.sync();
    await phone.sync();
    await laptop.sync();
    for (const each of [laptop, phone]) {
      expect(each.get("doneAssignmentIds")).toEqual(expect.arrayContaining(["hw1", "hw2", "hw5", "quiz3"]));
      expect(each.get("stickyNotes")).toHaveLength(2);
    }
    expect(laptop.storage.get("stickyNotes")).toBe(phone.storage.get("stickyNotes"));
  });

  it("starts over when the other device saved in between, instead of overwriting it", async () => {
    const { clock, laptop, phone } = setUp();
    await laptop.sync();
    await phone.sync();
    clock.now = 2000;
    phone.save("doneAssignmentIds", ["hw1", "hw2", "phone"]);
    // While the phone is waiting on the cloud, the laptop saves and syncs first.
    let laptopRound: Promise<unknown> = Promise.resolve();
    phone.whilePulling(() => {
      laptop.save("doneAssignmentIds", ["hw1", "hw2", "laptop"]);
      laptopRound = laptop.sync();
    });
    await phone.sync();
    await laptopRound;
    await phone.sync();
    await laptop.sync();
    expect(laptop.get("doneAssignmentIds")).toEqual(expect.arrayContaining(["phone", "laptop"]));
    expect(phone.get("doneAssignmentIds")).toEqual(expect.arrayContaining(["phone", "laptop"]));
  });

  it("waits to apply the other device's changes while this one is busy (like a running focus timer)", async () => {
    const { clock, laptop, phone } = setUp();
    await laptop.sync();
    await phone.sync();
    clock.now = 2000;
    phone.save("doneAssignmentIds", ["hw1"]);
    await phone.sync();
    laptop.setBusy(true);
    expect(await laptop.sync()).toEqual({ kind: "waiting" });
    expect(laptop.get("doneAssignmentIds")).toEqual(["hw1", "hw2"]);
    laptop.setBusy(false);
    expect(await laptop.sync()).toEqual({ kind: "synced", incoming: ["doneAssignmentIds"], sent: [] });
    expect(laptop.get("doneAssignmentIds")).toEqual(["hw1"]);
  });

  it("doesn't overwrite something saved here while it was waiting on the cloud", async () => {
    const { clock, laptop, phone } = setUp();
    await laptop.sync();
    await phone.sync();
    clock.now = 2000;
    phone.save("stickyNotes", [{ id: "n1", text: "phone" }]);
    await phone.sync();
    laptop.whilePulling(() => laptop.storage.set("stickyNotes", JSON.stringify([{ id: "n9", text: "typed just now" }])));
    await laptop.sync();
    // Kept, and merged with the phone's note that arrived in the same round.
    expect(laptop.get("stickyNotes")).toEqual(expect.arrayContaining([{ id: "n9", text: "typed just now" }, { id: "n1", text: "phone" }]));
  });

  // Found by an independent review (2026-11-11): the next round treated the note typed mid-sync as
  // replacing the phone's note, so the phone's note was erased on both devices.
  it("keeps the other device's change too, after the next rounds, when something was saved mid-sync", async () => {
    const { clock, laptop, phone } = setUp();
    await laptop.sync();
    await phone.sync();
    clock.now = 2000;
    phone.save("stickyNotes", [{ id: "n1", text: "phone" }]);
    phone.save("doneAssignmentIds", ["hw1", "hw2", "hw7"]);
    await phone.sync();
    laptop.whilePulling(() => {
      laptop.storage.set("stickyNotes", JSON.stringify([{ id: "n9", text: "typed just now" }]));
      laptop.storage.set("doneAssignmentIds", JSON.stringify(["hw1", "hw2", "hw8"]));
    });
    await laptop.sync();
    clock.now = 3000;
    await laptop.sync();
    await phone.sync();
    await laptop.sync();
    for (const device of [laptop, phone]) {
      expect(device.get("stickyNotes")).toEqual(expect.arrayContaining([{ id: "n1", text: "phone" }, { id: "n9", text: "typed just now" }]));
      expect(device.get("doneAssignmentIds")).toEqual(expect.arrayContaining(["hw1", "hw2", "hw7", "hw8"]));
    }
  });
});
