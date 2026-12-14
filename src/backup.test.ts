import { describe, expect, it } from "vitest";
import type { Backup } from "./backup";
import { backupFileName, backupSummary, makeBackup, parseBackup, restoreBackup } from "./backup";

const KEYS = ["stickyNotes", "flashcardDecks", "theme", "canvasFeedUrl"];

function fakeStorage(initial: Record<string, string>) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    read: (key: string) => store.get(key) ?? null,
    write: (key: string, value: string | null) => {
      if (value === null) store.delete(key);
      else store.set(key, value);
      return true;
    },
  };
}

describe("backup round trip", () => {
  it("restores a deleted note from a backup file", () => {
    const storage = fakeStorage({ stickyNotes: '[{"id":"n1"},{"id":"n2"}]', theme: '{"preset":"night"}' });
    const file = JSON.stringify(makeBackup(KEYS, storage.read, new Date(2026, 9, 16, 15, 20)));

    storage.write("stickyNotes", '[{"id":"n1"}]'); // a note gets deleted
    storage.write("canvasFeedUrl", "https://canvas.illinois.edu/feeds/x.ics"); // added after the backup

    const backup = parseBackup(file, KEYS) as Backup;
    expect(restoreBackup(backup, KEYS, storage.read, storage.write)).toBe(true);
    expect(storage.store.get("stickyNotes")).toBe('[{"id":"n1"},{"id":"n2"}]');
    expect(storage.store.has("canvasFeedUrl")).toBe(false);
  });

  it("puts everything back if the browser runs out of room partway", () => {
    const storage = fakeStorage({ stickyNotes: "[]", theme: "old" });
    const backup = makeBackup(KEYS, () => "new", new Date());
    const write = (key: string, value: string | null) => (key === "theme" && value === "new" ? false : storage.write(key, value));
    expect(restoreBackup(backup, KEYS, storage.read, write)).toBe(false);
    expect(Object.fromEntries(storage.store)).toEqual({ stickyNotes: "[]", theme: "old" });
  });
});

describe("parseBackup", () => {
  it("rejects files that aren't backups and ignores unknown keys", () => {
    expect(parseBackup("not json", KEYS)).toContain("isn't a Homebase backup");
    expect(parseBackup('{"hello":1}', KEYS)).toContain("isn't a Homebase backup");
    expect(parseBackup('{"app":"coursework-dashboard","version":99,"data":{}}', KEYS)).toContain("newer version");
    const backup = parseBackup('{"app":"coursework-dashboard","version":1,"savedAt":5,"data":{"theme":"t","evil":"x","stickyNotes":3}}', KEYS);
    expect(backup).toEqual({ app: "coursework-dashboard", version: 1, savedAt: 5, data: { theme: "t" } });
  });
});

describe("backupSummary and file name", () => {
  it("says what's inside", () => {
    const backup = makeBackup(KEYS, (key) => ({ stickyNotes: '[1,2,3]', flashcardDecks: "[1]", theme: "{}" })[key] ?? null, new Date());
    expect(backupSummary(backup)).toEqual(["3 sticky notes", "1 flashcard deck", "your theme"]);
    expect(backupFileName(new Date(2026, 9, 6))).toBe("homebase-backup-2026-10-06.json");
  });
});
