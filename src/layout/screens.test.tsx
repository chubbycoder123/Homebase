// @vitest-environment jsdom
// Screen tests: these put a piece of the app on a test page and click it like a person would.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LayoutPanel from "../LayoutPanel";
import Fold from "./Fold";
import MoreMenu from "./MoreMenu";
import { DEFAULT_LAYOUT } from "./tabs";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("☰ More menu", () => {
  const items = (onSelect = vi.fn()) =>
    ["Guide", "Reminders", "Theme", "Layout", "Backup"].map((label) => ({ id: label.toLowerCase(), icon: "•", label, open: label === "Theme", onSelect }));

  it("opens a menu with every panel, says which one is open, and closes after picking one", () => {
    const onSelect = vi.fn();
    render(<MoreMenu items={items(onSelect)} />);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["• Guide", "• Reminders", "• Theme · open", "• Layout", "• Backup"]);
    fireEvent.click(screen.getByRole("menuitem", { name: /Backup/ }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes with Escape or a click somewhere else", () => {
    render(<MoreMenu items={items()} />);
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("folding sections", () => {
  it("shows one line with a summary until clicked, and remembers it was opened", () => {
    const { container, unmount } = render(
      <Fold id="test:fold" title="Big events" summary="2 coming up">
        <p>Midterm on Wednesday</p>
      </Fold>,
    );
    const details = container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(screen.getByText("2 coming up")).toBeTruthy();
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(screen.getByText("Hide big events")).toBeTruthy();
    unmount();
    // Opening the app again keeps it open.
    const again = render(
      <Fold id="test:fold" title="Big events" summary="2 coming up">
        <p>Midterm on Wednesday</p>
      </Fold>,
    );
    expect(again.container.querySelector("details")!.open).toBe(true);
  });
});

describe("⚙️ Layout", () => {
  it("offers every tab placement, including Right side, and picking one changes the layout", () => {
    const onChange = vi.fn();
    render(<LayoutPanel layout={DEFAULT_LAYOUT} onChange={onChange} onClose={() => {}} />);
    const placements = ["Top", "Left side", "Right side", "Bottom"].map((name) => screen.getByRole("radio", { name }));
    expect(placements[0].getAttribute("aria-checked")).toBe("true");
    fireEvent.click(placements[2]);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ placement: "right" }));
  });
});
