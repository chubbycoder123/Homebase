// @vitest-environment jsdom
// Teaching a website: three clicks on one assignment become a recipe that finds every similar
// assignment. Each page below copies a common way homework sites lay out their lists.

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

type Recipe = { item: string; title: string; date: string; done: string | null; doneText: string | null };
type Item = { title: string; date: string; done: boolean; link: string };
let learnRecipe: (title: Element, date: Element, done: Element | null) => Recipe & { error?: string };
let readItems: (recipe: Recipe) => Item[];

beforeAll(async () => {
  // @ts-expect-error The extension is plain JavaScript with no type declarations.
  await import("./recipe.js");
  ({ learnRecipe, readItems } = (globalThis as unknown as { courseworkRecipe: { learnRecipe: typeof learnRecipe; readItems: typeof readItems } }).courseworkRecipe);
});

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const $ = (selector: string) => {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`no ${selector}`);
  return found;
};

// Like cs124.org/lessons (Nov 2026): each lesson is a heading with a status icon, a link, and a date
// inside the link. The status says done or not in data-status; a lesson with no homework has no icon.
function cs124Page() {
  const lesson = (id: string, date: string, title: string, status: string | null) => `
    <div class="MuiBox-root css-19ltd6m"><h3 class="MuiTypography-root MuiTypography-h3 css-18551rx" data-et="true" data-et-id="${id}">
      ${status ? `<span class="MuiBox-root css-d9bn7m" role="img" aria-label="Homework (${status})" data-status="${status}"><svg class="MuiSvgIcon-root css-1bz77pg" viewBox="0 0 24 24"><path id="path-${id}" d="M12 2"></path></svg></span>` : ""}
      <a class="MuiTypography-root MuiLink-root css-1cru1yj" href="/lessons/Fall2026/java/${id}"><kbd class="MuiTypography-root MuiTypography-kbd css-1rh4bee">${date}</kbd>: ${title}</a>
    </h3><p>About this lesson.</p></div>`;
  // Links on the page are relative to cs124.org.
  document.head.innerHTML = `<base href="https://www.cs124.org/">`;
  document.body.innerHTML = `<nav><a href="/">Home</a></nav><main>
    ${lesson("trees", "Thu 11/05/2026", "Trees", "done")}
    ${lesson("recursion", "Wed 11/04/2026", "Recursion", "started")}
    ${lesson("testing", "Fri 09/25/2026", "Testing and Compilation", null)}
    ${lesson("lists", "Mon 08/24/2026", "Lists", "done")}
  </main>`;
}

describe("teaching a site like cs124.org", () => {
  it("finds every lesson from clicks on one, and tells done from started by the status", () => {
    cs124Page();
    const recipe = learnRecipe($("#path-trees").closest("h3")!.querySelector("a")!, $("#path-trees").closest("h3")!.querySelector("kbd")!, $("#path-trees"));
    expect(recipe.error).toBeUndefined();
    const items = readItems(recipe);
    expect(items.map((item) => [item.title, item.date, item.done])).toEqual([
      ["Thu 11/05/2026: Trees", "Thu 11/05/2026", true],
      ["Wed 11/04/2026: Recursion", "Wed 11/04/2026", false],
      ["Fri 09/25/2026: Testing and Compilation", "Fri 09/25/2026", false],
      ["Mon 08/24/2026: Lists", "Mon 08/24/2026", true],
    ]);
    // Links point at the real lesson pages, made absolute.
    expect(items[0].link).toMatch(/^https?:\/\/.*\/lessons\/Fall2026\/java\/trees$/);
  });

  it("ignores generated class names, which change between visits", () => {
    cs124Page();
    const heading = $("h3[data-et-id='trees']");
    const recipe = learnRecipe(heading.querySelector("a")!, heading.querySelector("kbd")!, heading.querySelector("svg")!);
    expect(JSON.stringify(recipe)).not.toMatch(/css-/);
    // The site redeploys with new generated names; the recipe still works.
    document.body.innerHTML = document.body.innerHTML.replace(/css-[a-z0-9]+/g, "css-zz9new");
    expect(readItems(recipe)).toHaveLength(4);
  });
});

// Like a course site's homework table: one row per assignment, with the status written as words.
function tablePage() {
  const row = (name: string, due: string, status: string) => `<tr class="assignment-row"><td class="name"><a href="https://course.example.edu/hw/${encodeURIComponent(name)}">${name}</a></td><td class="due">${due}</td><td class="status">${status}</td></tr>`;
  document.body.innerHTML = `<table><thead><tr><th>Name</th><th>Due</th><th>Status</th></tr></thead><tbody>
    ${row("Homework 1", "Sep 3 at 11:59pm", "Submitted")}
    ${row("Homework 2", "Sep 10 at 11:59pm", "Not submitted")}
    ${row("Homework 3", "Sep 17 at 11:59pm", "Submitted")}
  </tbody></table>`;
}

describe("teaching a site that lists homework in a table", () => {
  it("tells “Submitted” from “Not submitted” by the words, since every row has a status", () => {
    tablePage();
    const first = document.querySelectorAll("tr.assignment-row")[0];
    const recipe = learnRecipe(first.querySelector("a")!, first.querySelector(".due")!, first.querySelector(".status")!);
    expect(recipe.doneText).toBe("submitted");
    expect(readItems(recipe).map((item) => [item.title, item.done])).toEqual([
      ["Homework 1", true],
      ["Homework 2", false],
      ["Homework 3", true],
    ]);
  });

  it("works from a click on a not-done row too, as long as its status is the done one", () => {
    tablePage();
    // Teaching from the third row (which is done) finds the same three.
    const third = document.querySelectorAll("tr.assignment-row")[2];
    const recipe = learnRecipe(third.querySelector("td.name")!, third.querySelector(".due")!, third.querySelector(".status")!);
    expect(readItems(recipe).filter((item) => item.done)).toHaveLength(2);
  });

  it("marks nothing done when the site doesn't show it", () => {
    tablePage();
    const first = document.querySelectorAll("tr.assignment-row")[0];
    const recipe = learnRecipe(first.querySelector("a")!, first.querySelector(".due")!, null);
    expect(recipe.done).toBeNull();
    expect(readItems(recipe).every((item) => !item.done)).toBe(true);
    expect(readItems(recipe)).toHaveLength(3);
  });
});

// Like a card layout where finished work gets a check icon and unfinished work has none.
function cardPage() {
  const card = (title: string, due: string, finished: boolean) => `<li class="card"><div class="card-body"><h4 class="card-title">${title}</h4><span class="card-due">Due ${due}</span>${finished ? `<svg class="icon-check"><path class="tick" d="M0"></path></svg>` : ""}</div></li>`;
  document.body.innerHTML = `<ul class="cards">${card("Lab 1", "2026-11-02", true)}${card("Lab 2", "2026-11-09", false)}${card("Lab 3", "2026-11-16", false)}</ul>`;
}

describe("teaching a site with cards and check icons", () => {
  it("counts a card done when it has the icon, and a click on the icon's drawing means the whole icon", () => {
    cardPage();
    const first = $("li.card");
    const recipe = learnRecipe(first.querySelector("h4")!, first.querySelector(".card-due")!, first.querySelector("path")!);
    expect(readItems(recipe).map((item) => [item.title, item.date, item.done])).toEqual([
      ["Lab 1", "Due 2026-11-02", true],
      ["Lab 2", "Due 2026-11-09", false],
      ["Lab 3", "Due 2026-11-16", false],
    ]);
  });

  it("works when the name and date are the same spot", () => {
    document.body.innerHTML = `<div><p class="hw">HW 1 — due 11/12</p><p class="hw">HW 2 — due 11/19</p></div>`;
    const first = $("p.hw");
    const recipe = learnRecipe(first, first, null);
    expect(readItems(recipe).map((item) => [item.title, item.date])).toEqual([
      ["HW 1 — due 11/12", "HW 1 — due 11/12"],
      ["HW 2 — due 11/19", "HW 2 — due 11/19"],
    ]);
  });
});

describe("teaching mistakes and odd pages", () => {
  it("explains when there's nothing else like what you clicked", () => {
    document.body.innerHTML = `<div id="only"><h2>Final project</h2><p>Due Dec 10</p></div><footer>Contact</footer>`;
    const recipe = learnRecipe($("h2"), $("#only p"), null);
    expect(recipe.error).toMatch(/Couldn't find other items/);
  });

  it("asks for the name and date first", () => {
    expect(learnRecipe(null as unknown as Element, null as unknown as Element, null).error).toMatch(/name and its due date/);
  });

  it("skips items with no name or date, and keeps only https links", () => {
    document.body.innerHTML = `<ul>
      <li class="hw"><a href="javascript:alert(1)">Bad link</a> <i>Nov 3</i></li>
      <li class="hw"><a href="http://plain.example.com/x">Plain</a> <i>Nov 4</i></li>
      <li class="hw"><a href="https://ok.example.com/y">Good</a> <i>Nov 5</i></li>
      <li class="hw"><a href="https://ok.example.com/z">No date</a> <i></i></li>
    </ul>`;
    const first = $("li.hw");
    const recipe = learnRecipe(first.querySelector("a")!, first.querySelector("i")!, null);
    expect(readItems(recipe).map((item) => [item.title, item.link])).toEqual([
      ["Bad link", ""],
      ["Plain", ""],
      ["Good", "https://ok.example.com/y"],
    ]);
  });

  it("reads nothing (instead of failing) with a broken recipe", () => {
    expect(readItems({ item: "li[[[", title: "", date: "", done: null, doneText: null })).toEqual([]);
    document.body.innerHTML = `<li class="hw">A</li><li class="hw">B</li>`;
    expect(readItems({ item: "li.hw", title: ":scope > ((", date: "", done: null, doneText: null })).toEqual([]);
  });

  it("keeps very long names and dates short", () => {
    document.body.innerHTML = `<p class="x">${"A".repeat(1000)}</p><p class="x">B</p>`;
    const recipe = learnRecipe($("p.x"), $("p.x"), null);
    expect(readItems(recipe)[0].title).toHaveLength(300);
    expect(readItems(recipe)[0].date).toHaveLength(120);
  });

  it("handles emoji and other languages in names", () => {
    document.body.innerHTML = `<ol><li class="t"><b>📝 Tarea 1: ¿Qué es?</b><time>3 nov 2026</time></li><li class="t"><b>宿題 2</b><time>10 nov 2026</time></li></ol>`;
    const first = $("li.t");
    const recipe = learnRecipe(first.querySelector("b")!, first.querySelector("time")!, null);
    expect(readItems(recipe).map((item) => item.title)).toEqual(["📝 Tarea 1: ¿Qué es?", "宿題 2"]);
  });
});
