import { describe, expect, it } from "vitest";
import { mergeSaved } from "./merge";

const text = (value: unknown) => JSON.stringify(value);
const merged = (base: unknown, local: unknown, remote: unknown, localIsNewer = true) =>
  JSON.parse(mergeSaved(base === undefined ? undefined : text(base), text(local), text(remote), localIsNewer) ?? "null") as unknown;

describe("merging the laptop's and phone's saved data", () => {
  it("takes the side that changed when only one did", () => {
    expect(mergeSaved(text(["a"]), text(["a"]), text(["a", "b"]), true)).toBe(text(["a", "b"]));
    expect(mergeSaved(text(["a"]), text(["a", "c"]), text(["a"]), false)).toBe(text(["a", "c"]));
    expect(mergeSaved(text(["a"]), null, text(["a"]), false)).toBeNull();
  });

  it("keeps both devices' check-offs, and an uncheck on either", () => {
    // The laptop's extension checked off hw5; on the phone Ryan checked quiz3 and unchecked hw1.
    expect(merged(["hw1", "hw2"], ["hw1", "hw2", "hw5"], ["hw2", "quiz3"])).toEqual(["hw2", "hw5", "quiz3"]);
  });

  it("keeps notes added or deleted on either device, and only a note edited on both goes to the newer edit", () => {
    const note = (id: string, text: string) => ({ id, text, x: 0 });
    const base = [note("1", "old"), note("2", "keep"), note("3", "delete me")];
    const laptop = [note("1", "laptop edit"), note("2", "keep"), note("3", "delete me"), note("4", "laptop new")];
    const phone = [note("1", "phone edit"), note("2", "keep"), note("5", "phone new")];
    expect(merged(base, laptop, phone, false)).toEqual([note("1", "phone edit"), note("2", "keep"), note("5", "phone new"), note("4", "laptop new")]);
    expect(merged(base, laptop, phone, true)).toEqual([note("1", "laptop edit"), note("2", "keep"), note("4", "laptop new"), note("5", "phone new")]);
  });

  it("merges settings and maps setting by setting", () => {
    // Estimates (assignment → minutes): each device set a different one.
    expect(merged({ a: 30 }, { a: 30, b: 60 }, { a: 90 })).toEqual({ a: 90, b: 60 });
    // Theme: the laptop changed the accent, the phone switched to dark mode.
    expect(merged({ accent: "#111", mode: "light" }, { accent: "#f00", mode: "light" }, { accent: "#111", mode: "dark" })).toEqual({ accent: "#f00", mode: "dark" });
    // Both changed the same setting: the newer one wins.
    expect(merged({ unit: "F" }, { unit: "C" }, { unit: "K" }, false)).toEqual({ unit: "K" });
  });

  it("lets the newer side win plain text it can't merge, like the Canvas link", () => {
    expect(mergeSaved("https://old", "https://laptop", "https://phone", true)).toBe("https://laptop");
    expect(mergeSaved("https://old", "https://laptop", "https://phone", false)).toBe("https://phone");
  });

  it("joins a new device without losing what's already in the cloud", () => {
    // The phone's first sync: it has only its own Canvas link check-off; the cloud has the laptop's.
    expect(merged(undefined, ["phone-only"], ["hw1", "hw2"], false)).toEqual(["hw1", "hw2", "phone-only"]);
    // Its default theme doesn't replace the laptop's.
    expect(merged(undefined, { accent: "#13294b", mode: "light" }, { accent: "#f00", mode: "dark" }, false)).toEqual({ accent: "#f00", mode: "dark" });
  });

  it("keeps the exact text a device saved when the result matches it", () => {
    const spaced = '{ "a": 1 }';
    expect(mergeSaved('{"a":0}', spaced, '{"a":1}', true)).toBe(spaced);
  });
});
