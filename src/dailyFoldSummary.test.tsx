// @vitest-environment jsdom
// The folded "Daily tasks" line keeps up with the list: adding, checking off, and removing a task
// changes it right away (Ryan saw it stay the same, 2026-11-08).

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

beforeEach(() => {
  setUpTestPage();
  collectConsoleErrors();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function foldedLine(): string {
  const title = [...document.querySelectorAll(".fold-title")].find((element) => element.textContent === "Daily tasks");
  return title?.parentElement?.querySelector(".fold-note")?.textContent ?? "";
}

async function addTask(text: string) {
  await act(async () => fireEvent.change(screen.getByLabelText("New daily task"), { target: { value: text } }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
}

describe("the folded Daily tasks line", () => {
  it("changes when tasks are added, checked off, and removed", async () => {
    await act(async () => {
      render(<App />);
    });
    expect(foldedLine()).toBe("No daily tasks yet");

    await addTask("Stretch");
    await addTask("Read");
    expect(foldedLine()).toBe("2 of 2 left today");

    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Stretch" })));
    expect(foldedLine()).toBe("1 of 2 left today");

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove “Read” from your daily list" })));
    expect(foldedLine()).toBe("All 1 done today");
  });

  // Found by the fresh-eyes test (2026-11-13): Undo put back the whole list as it was, so a change
  // made after removing a task (here, unticking another one) was undone too.
  it("Undo puts back only the removed task and keeps changes made since", async () => {
    await act(async () => {
      render(<App />);
    });
    await addTask("Stretch");
    await addTask("Read");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove “Read” from your daily list" })));
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Stretch" })));
    expect(foldedLine()).toBe("All 1 done today");

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect(foldedLine()).toBe("1 of 2 left today");
    expect((screen.getByRole("checkbox", { name: "Stretch" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole("checkbox", { name: "Read" })).toHaveLength(1);
  });
});
