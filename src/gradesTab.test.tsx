// @vitest-environment jsdom
// The 🎓 Grades tab (2026-11-13): Canvas grades fill in on their own through the extension, a
// changed weight changes the grade and survives a reload, and classes can be added by hand without
// the extension.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { APP_MESSAGE_SOURCE, EXTENSION_MESSAGE_SOURCE } from "./focus/blocking";
import { EXTENSION_WAIT_MS, forgetExtensionStatus, NEWEST_EXTENSION_VERSION } from "./focus/extensionStatus";
import { collectConsoleErrors, setUpTestPage } from "./testing/testPage";

let errors: ReturnType<typeof collectConsoleErrors>;
let stopExtension: (() => void) | null = null;

const CHEM = {
  canvasId: "101",
  code: "chem_102_120268_260836",
  name: "General Chemistry I",
  overall: null,
  letter: null,
  groups: [
    { id: "1", name: "Exams", weight: 60, earned: 85, possible: 100, graded: 1 },
    { id: "2", name: "Homework", weight: 40, earned: 190, possible: 200, graded: 4 },
  ],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  setUpTestPage();
  errors = collectConsoleErrors();
  forgetExtensionStatus();
});

afterEach(() => {
  stopExtension?.();
  stopExtension = null;
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  expect(errors.mock.calls.filter(([message]) => !String(message).includes("act("))).toEqual([]);
});

// An extension that answers the app's request for grades.
function installExtension(grades: unknown[], version = NEWEST_EXTENSION_VERSION) {
  let asked = 0;
  const listen = (event: MessageEvent) => {
    if (event.data?.source !== APP_MESSAGE_SOURCE) return;
    const reply = (data: object) => window.dispatchEvent(new MessageEvent("message", { data: { source: EXTENSION_MESSAGE_SOURCE, requestId: event.data.requestId, ...data }, origin: window.location.origin, source: window }));
    if (event.data.type === "ping") reply({ type: "ready", version, sites: null, updatedAt: 0 });
    if (event.data.type !== "check-grades") return;
    asked++;
    reply({ type: "grades-checking" });
    reply({ type: "grades", grades });
  };
  window.addEventListener("message", listen);
  stopExtension = () => window.removeEventListener("message", listen);
  return () => asked;
}

async function openGrades() {
  await act(async () => {
    render(<App />);
  });
  await act(async () => fireEvent.click(screen.getByRole("tab", { name: /Grades/ })));
  // The page's messages to and from the extension are delivered on the next timer tick.
  await act(async () => vi.advanceTimersByTime(1));
}

const card = (name: string) => screen.getByRole("heading", { name }).closest("li") as HTMLElement;

describe("the Grades tab", () => {
  it("says right away that an extension too old for grades needs updating, without asking it", async () => {
    const asked = installExtension([CHEM], "1.8.0");
    await openGrades();
    expect(screen.getByText(/Your Coursework extension \(1\.8\.0\) is too old to read grades/)).toBeTruthy();
    expect(asked()).toBe(0);
  });

  it("fills in Canvas grades on its own, works one out from the categories, and keeps a changed weight after a reload", async () => {
    const asked = installExtension([CHEM]);
    await openGrades();
    const chem = card("CHEM 102");
    // (60×85 + 40×95) / 100 = 89.0, a B+.
    expect(within(chem).getByText("89.0%")).toBeTruthy();
    expect(within(chem).getByText("B+")).toBeTruthy();
    expect(chem.textContent).toContain("Canvas doesn't show an overall grade");
    expect(chem.textContent).toContain("190 / 200 pts");

    await act(async () => fireEvent.change(within(chem).getByLabelText("Weight of Exams"), { target: { value: "40" } }));
    // Weights now add up to 80: (40×85 + 40×95) / 80 = 90.0.
    expect(within(card("CHEM 102")).getByText("90.0%")).toBeTruthy();
    expect(card("CHEM 102").textContent).toContain("The weights add up to 80%");

    cleanup();
    await openGrades();
    // Checked just now, so Canvas isn't asked again, and the change is still there.
    expect(asked()).toBe(1);
    expect(within(card("CHEM 102")).getByText("90.0%")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Refresh" })));
    expect(asked()).toBe(2);
    expect((within(card("CHEM 102")).getByLabelText("Weight of Exams") as HTMLInputElement).value).toBe("40");

    await act(async () => fireEvent.click(within(card("CHEM 102")).getByRole("button", { name: "Use Canvas's numbers for Exams" })));
    expect(within(card("CHEM 102")).getByText("89.0%")).toBeTruthy();
  });

  // Looks (2026-11-17): the chosen look is used and remembered after a reload.
  it("switches between the Cards, Compact, and Bold looks and remembers the choice", async () => {
    installExtension([CHEM]);
    await openGrades();
    const list = () => card("CHEM 102").parentElement as HTMLElement;
    expect(list().className).toContain("grade-look-cards");
    expect(within(card("CHEM 102")).getByText("B+").className).toContain("grade-band-b");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Bold" })));
    expect(list().className).toContain("grade-look-bold");
    expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Typewriter" })));
    expect(list().className).toContain("grade-font-typewriter");
    cleanup();
    await openGrades();
    expect(list().className).toContain("grade-look-bold");
    expect(list().className).toContain("grade-font-typewriter");
    expect(screen.getByRole("button", { name: "Typewriter" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows Canvas's overall grade when it has one", async () => {
    installExtension([{ ...CHEM, overall: 93.4, letter: "A" }]);
    await openGrades();
    expect(within(card("CHEM 102")).getByText("93.4%")).toBeTruthy();
    expect(card("CHEM 102").textContent).toContain("From Canvas.");
  });

  it("without the extension, says so and lets you add a class and its categories by hand", async () => {
    await openGrades();
    await act(async () => vi.advanceTimersByTime(EXTENSION_WAIT_MS));
    expect(screen.getByText(/To fill in grades from Canvas automatically/)).toBeTruthy();

    await act(async () => fireEvent.change(screen.getByLabelText("Class name"), { target: { value: "CS 124" } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add class" })));
    const cs = () => card("CS 124");
    for (const [name, weight, score] of [
      ["MPs", "50", "100"],
      ["Quizzes", "50", "80"],
    ]) {
      await act(async () => fireEvent.change(within(cs()).getByLabelText("New category for CS 124"), { target: { value: name } }));
      await act(async () => fireEvent.click(within(cs()).getByRole("button", { name: "+ Add category" })));
      await act(async () => fireEvent.change(within(cs()).getByLabelText(`Weight of ${name}`), { target: { value: weight } }));
      await act(async () => fireEvent.change(within(cs()).getByLabelText(`Your score in ${name}`), { target: { value: score } }));
    }
    expect(within(cs()).getByText("90.0%")).toBeTruthy();
    expect(within(cs()).getByText("A-")).toBeTruthy();

    // A score out of range isn't saved.
    await act(async () => fireEvent.change(within(cs()).getByLabelText("Your score in MPs"), { target: { value: "900" } }));
    expect(within(cs()).getByLabelText("Your score in MPs").getAttribute("aria-invalid")).toBe("true");
    // Says why it isn't used, instead of quietly ignoring it (fresh-eyes test, 2026-11-13).
    expect(within(cs()).getByText("0–150 only")).toBeTruthy();
    expect(within(cs()).getByText("90.0%")).toBeTruthy();

    // A score typed as a fraction is used as its percent and stays a fraction (2026-11-14).
    const mps = () => within(cs()).getByLabelText("Your score in MPs") as HTMLInputElement;
    await act(async () => fireEvent.change(mps(), { target: { value: "45/" } }));
    expect(mps().getAttribute("aria-invalid")).toBe("false");
    expect(within(cs()).getByText("90.0%")).toBeTruthy();
    await act(async () => fireEvent.change(mps(), { target: { value: "45/50" } }));
    // (50×90 + 50×80) / 100 = 85.0.
    expect(within(cs()).getByText("85.0%")).toBeTruthy();
    expect(within(cs()).getByText("= 90.0%")).toBeTruthy();
    await act(async () => fireEvent.change(mps(), { target: { value: "45/0" } }));
    expect(within(cs()).getByText("A number or a fraction like 45/50")).toBeTruthy();
    expect(within(cs()).getByText("85.0%")).toBeTruthy();
    await act(async () => fireEvent.blur(mps()));
    expect(mps().value).toBe("45/50");
    cleanup();
    await openGrades();
    expect(mps().value).toBe("45/50");
    await act(async () => fireEvent.change(mps(), { target: { value: "100" } }));
    expect(within(cs()).getByText("90.0%")).toBeTruthy();

    // The same class twice (any capitals) isn't added.
    await act(async () => fireEvent.change(screen.getByLabelText("Class name"), { target: { value: "cs 124" } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add class" })));
    expect(screen.getByRole("alert").textContent).toBe("CS 124 is already in your classes.");
    expect(screen.getAllByRole("heading", { name: /cs 124/i })).toHaveLength(1);

    await act(async () => fireEvent.click(within(cs()).getByRole("button", { name: "Delete class" })));
    expect(screen.queryByRole("heading", { name: "CS 124" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect(cs()).toBeTruthy();
  });
});
