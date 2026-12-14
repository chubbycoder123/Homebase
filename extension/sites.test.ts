import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import { cleanSites, cleanSiteUrl, readSites, startTeaching, withTab } from "./sites.js";

const recipe = { item: "li.hw", title: ":scope > a", date: ":scope > i", done: null };
const site = (id: string, url = "https://course.example.edu/hw") => ({ id, url, recipe });

// A stand-in for Edge's tabs: each new tab "finishes loading" right away unless told not to.
function fakeTabs({ load = true } = {}) {
  const listeners = new Set<(id: number, info: { status: string }) => void>();
  let next = 1;
  return {
    created: [] as { url: string; active: boolean }[],
    removed: [] as number[],
    onUpdated: { addListener: (listener: (id: number, info: { status: string }) => void) => listeners.add(listener), removeListener: (listener: (id: number, info: { status: string }) => void) => listeners.delete(listener) },
    query: vi.fn(async () => []),
    async create(options: { url: string; active: boolean }) {
      this.created.push(options);
      const id = next++;
      if (load) setTimeout(() => listeners.forEach((listener) => listener(id, { status: "complete" })), 0);
      return { id };
    },
    async remove(id: number) {
      this.removed.push(id);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("which taught sites the extension will open", () => {
  it("only opens https pages, never javascript: or plain http", () => {
    expect(cleanSiteUrl("https://course.example.edu/hw")).toBe("https://course.example.edu/hw");
    expect(cleanSiteUrl("http://course.example.edu/hw")).toBeNull();
    expect(cleanSiteUrl("javascript:alert(1)")).toBeNull();
    expect(cleanSiteUrl("not a url")).toBeNull();
  });

  it("drops sites with a bad address or recipe, and opens at most 20", () => {
    const many = Array.from({ length: 25 }, (_, index) => site(`s${index}`));
    expect(cleanSites(many)).toHaveLength(20);
    expect(cleanSites([site("ok"), site("bad", "http://x.edu"), { id: "no-recipe", url: "https://x.edu" }, { ...site("bad-done"), recipe: { ...recipe, done: 5 } }, null, "x"]).map((each: { id: string }) => each.id)).toEqual(["ok"]);
    expect(cleanSites("nope")).toEqual([]);
  });
});

describe("opening a site in a tab", () => {
  it("does its work once the tab has loaded, then closes it", async () => {
    const tabs = fakeTabs();
    const answer = withTab("https://x.edu", async (tabId: number) => `read tab ${tabId}`, { tabs });
    await vi.runAllTimersAsync();
    expect(await answer).toBe("read tab 1");
    expect(tabs.created).toEqual([{ url: "https://x.edu", active: false }]);
    expect(tabs.removed).toEqual([1]);
  });

  it("gives up on a site that never finishes loading, and still closes its tab", async () => {
    const tabs = fakeTabs({ load: false });
    const answer = withTab("https://slow.example.edu", async () => "never", { tabs });
    const failed = expect(answer).rejects.toThrow(/took too long/);
    await vi.advanceTimersByTimeAsync(41_000);
    await failed;
    expect(tabs.removed).toEqual([1]);
  });

  it("teaching opens a tab you can see, with the bar, and leaves it open", async () => {
    const tabs = fakeTabs();
    const scripting = { executeScript: vi.fn(async () => []) };
    const opened = startTeaching("https://course.example.edu/hw", { tabs, scripting });
    await vi.runAllTimersAsync();
    expect(await opened).toBe(1);
    expect(tabs.created[0].active).toBe(true);
    expect(scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 1 }, files: ["recipe.js", "picker.js"] });
    expect(tabs.removed).toEqual([]);
    await expect(startTeaching("http://insecure.example.edu", { tabs, scripting })).rejects.toThrow(/https/);
  });
});

describe("reading every taught site on Refresh", () => {
  it("reads them one at a time, and one site's problem doesn't stop the others", async () => {
    const read = vi.fn(async ({ id }: { id: string }) => {
      if (id === "broken") throw new Error("boom");
      return [{ title: `${id} homework`, date: "Nov 5", done: false, link: "" }];
    });
    const answers = await readSites([site("physics"), site("broken"), site("art")], read);
    expect(answers).toEqual({
      physics: { items: [{ title: "physics homework", date: "Nov 5", done: false, link: "" }] },
      broken: { error: "Couldn't read that site. Click Refresh to try again." },
      art: { items: [{ title: "art homework", date: "Nov 5", done: false, link: "" }] },
    });
    expect(read.mock.calls.map(([each]) => each.id)).toEqual(["physics", "broken", "art"]);
  });

  it("does nothing when there are no taught sites (or an older app sends none)", async () => {
    expect(await readSites(undefined)).toEqual({});
    expect(await readSites([])).toEqual({});
  });
});
