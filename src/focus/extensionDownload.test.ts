import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILES } from "./extensionDownload";

describe("the downloadable extension", () => {
  it("includes every file in the extension folder (except tests), so a new one isn't left out", () => {
    const folder = readdirSync(new URL("../../extension", import.meta.url)).filter((name) => !name.endsWith(".test.ts"));
    expect(FILES.map(([name]) => name).sort()).toEqual(folder.sort());
  });
});
