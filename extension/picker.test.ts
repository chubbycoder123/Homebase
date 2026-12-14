// @vitest-environment jsdom
// The bar that teaches the app a website: it walks you through three clicks, keeps the site from
// reacting to them, and sends back what it learned when you click Finish.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import recipeSource from "./recipe.js?raw";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import pickerSource from "./picker.js?raw";

const sendMessage = vi.fn();

function homeworkPage() {
  document.body.innerHTML = `<ul>
    <li class="hw"><a class="name" href="https://course.example.edu/hw1">Homework 1</a><span class="due">Nov 3</span><span class="state" data-state="done">✓</span></li>
    <li class="hw"><a class="name" href="https://course.example.edu/hw2">Homework 2</a><span class="due">Nov 10</span><span class="state" data-state="todo">…</span></li>
    <li class="hw"><a class="name" href="https://course.example.edu/hw3">Homework 3</a><span class="due">Nov 17</span><span class="state" data-state="todo">…</span></li>
  </ul>`;
}

// Runs the scripts the way Edge injects them into the site's tab.
function openPicker() {
  new Function(recipeSource as string)();
  new Function(pickerSource as string)();
}

const host = () => document.querySelector("[data-coursework-picker]")?.shadowRoot ?? null;
const barText = () => host()?.querySelector(".text")?.textContent ?? "";
const barButton = (action: string) => host()!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;
function click(element: Element) {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true });
  element.dispatchEvent(event);
  return event;
}
const first = (selector: string) => document.querySelector(`li.hw ${selector}`)!;

beforeEach(() => {
  vi.useFakeTimers();
  sendMessage.mockReset();
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  (globalThis as { courseworkPickerOpen?: boolean }).courseworkPickerOpen = false;
  homeworkPage();
  openPicker();
});

afterEach(() => {
  // A bar left open would keep catching the next test's clicks, as it would on a real page.
  if (host()) click(barButton("cancel"));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.querySelectorAll("[data-coursework-picker]").forEach((element) => element.remove());
});

describe("the teaching bar", () => {
  it("walks through name, date, and done, then sends what it learned on Finish", () => {
    expect(barText()).toMatch(/Step 1 of 3: click the name/);
    click(first("a.name"));
    expect(barText()).toMatch(/Step 2 of 3/);
    click(first(".due"));
    expect(barText()).toMatch(/Step 3 of 3/);
    click(first(".state"));
    expect(barText()).toBe("Found 3 items, 1 done. If that sounds right, click Finish.");
    expect(barButton("finish").hidden).toBe(false);

    click(barButton("finish"));
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const message = sendMessage.mock.calls[0][0];
    expect(message.type).toBe("site-taught");
    expect(message.items.map((item: { title: string; done: boolean }) => [item.title, item.done])).toEqual([
      ["Homework 1", true],
      ["Homework 2", false],
      ["Homework 3", false],
    ]);
    // The bar and its outlines are gone afterward.
    expect(document.querySelector("[data-coursework-picker]")).toBeNull();
  });

  it("keeps the site from following your clicks, so a link doesn't open while you teach", () => {
    const followed = vi.fn();
    first("a.name").addEventListener("click", followed);
    const event = click(first("a.name"));
    expect(event.defaultPrevented).toBe(true);
    expect(followed).not.toHaveBeenCalled();
  });

  it("goes back a step, and sends “cancelled” on Cancel", () => {
    click(first("a.name"));
    click(barButton("back"));
    expect(barText()).toMatch(/Step 1 of 3/);
    click(barButton("cancel"));
    expect(sendMessage).toHaveBeenCalledWith({ type: "site-taught", cancelled: true });
  });

  it("lets you say the site doesn't show what's done", () => {
    click(first("a.name"));
    click(first(".due"));
    expect(barButton("no-done").hidden).toBe(false);
    click(barButton("no-done"));
    expect(barText()).toBe("Found 3 items. If that sounds right, click Finish.");
    click(barButton("finish"));
    expect(sendMessage.mock.calls[0][0].recipe.done).toBeNull();
  });

  it("won't finish when the clicks don't lead to other items, and says what to try", () => {
    document.body.insertAdjacentHTML("beforeend", `<section id="lone"><h2>Final project</h2><p>Due Dec 10</p></section>`);
    click(document.querySelector("#lone h2")!);
    click(document.querySelector("#lone p")!);
    click(barButton("no-done"));
    expect(barText()).toMatch(/Couldn't find other items like that one/);
    expect(barButton("finish").hidden).toBe(true);
  });

  it("opens only once even if Edge injects it twice", () => {
    openPicker();
    expect(document.querySelectorAll("div[data-coursework-picker]").length).toBeGreaterThan(0);
    expect([...document.documentElement.children].filter((element) => element.shadowRoot).length).toBe(1);
  });
});
