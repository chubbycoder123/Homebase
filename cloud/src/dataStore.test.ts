import { describe, expect, it } from "vitest";
import { MAX_VALUE_LENGTH, pullData, pushData, SyncStore } from "./dataStore";
import { fakeStorage } from "./fakeStorage";

describe("the shared copy of saved data", () => {
  it("starts empty, and hands each device only what changed since it last looked", async () => {
    const storage = fakeStorage();
    expect(await pullData(storage, 0)).toEqual({ ok: true, version: 0, entries: {} });
    expect(await pushData(storage, 0, { doneAssignmentIds: { value: '["a"]', at: 10 }, theme: { value: "{}", at: 10 } })).toEqual({ ok: true, version: 1 });
    expect(await pushData(storage, 1, { doneAssignmentIds: { value: '["a","b"]', at: 20 } })).toEqual({ ok: true, version: 2 });

    expect((await pullData(storage, 0)).entries).toEqual({ doneAssignmentIds: { value: '["a","b"]', at: 20 }, theme: { value: "{}", at: 10 } });
    expect(await pullData(storage, 1)).toEqual({ ok: true, version: 2, entries: { doneAssignmentIds: { value: '["a","b"]', at: 20 } } });
    expect((await pullData(storage, 2)).entries).toEqual({});
  });

  it("turns away a device that hasn't merged the newest copy, so it can't overwrite the other's changes", async () => {
    const storage = fakeStorage();
    await pushData(storage, 0, { stickyNotes: { value: "[1]", at: 10 } });
    // The phone and laptop both started from version 1; the laptop saves first.
    expect(await pushData(storage, 1, { stickyNotes: { value: "[1,2]", at: 20 } })).toEqual({ ok: true, version: 2 });
    expect(await pushData(storage, 1, { stickyNotes: { value: "[1,3]", at: 21 } })).toEqual({ ok: false, conflict: true, version: 2 });
    expect((await pullData(storage, 0)).entries.stickyNotes.value).toBe("[1,2]");
  });

  it("remembers removals, and refuses junk", async () => {
    const storage = fakeStorage();
    await pushData(storage, 0, { trash: { value: null, at: 5 } });
    expect((await pullData(storage, 0)).entries).toEqual({ trash: { value: null, at: 5 } });
    for (const junk of [null, [], {}, { "bad key!": { value: "x", at: 1 } }, { theme: { value: 5, at: 1 } }, { theme: { value: "x" } }, { theme: { value: "x".repeat(MAX_VALUE_LENGTH + 1), at: 1 } }]) {
      expect(await pushData(storage, 1, junk)).toEqual({ ok: false, error: expect.any(String) });
    }
    expect((await pullData(storage, 0)).version).toBe(1);
  });

  it("answers the worker's requests", async () => {
    const store = new SyncStore({ storage: fakeStorage() });
    const ask = (path: string, body: unknown) => store.fetch(new Request(`https://sync-data${path}`, { method: "POST", body: JSON.stringify(body) }));
    expect(await (await ask("/push", { baseVersion: 0, entries: { theme: { value: "{}", at: 1 } } })).json()).toEqual({ ok: true, version: 1 });
    expect(await (await ask("/pull", { since: 0 })).json()).toEqual({ ok: true, version: 1, entries: { theme: { value: "{}", at: 1 } } });
    expect((await ask("/other", {})).status).toBe(404);
  });
});
