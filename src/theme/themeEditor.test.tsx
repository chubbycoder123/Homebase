// @vitest-environment jsdom
// The 🎨 Theme panel, clicked like a person would: switching light and dark, and picking presets.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ThemeEditor from "../ThemeEditor";
import type { ThemeSettings } from "./theme";
import { EMPTY_THEME, isLight } from "./theme";

afterEach(cleanup);

function editor(theme: ThemeSettings, dark: boolean, onChange = vi.fn()) {
  return <ThemeEditor theme={theme} onChange={onChange} photo={null} onPhotoChange={() => {}} courses={[]} currentTab="assignments" dark={dark} onClose={() => {}} />;
}

const editingSide = () => screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent);

describe("🎨 Theme panel and dark mode", () => {
  it("picking a light preset while the app is dark keeps the dark background dark", () => {
    const onChange = vi.fn();
    render(editor(EMPTY_THEME, true, onChange));
    fireEvent.click(screen.getByRole("button", { name: /Ocean/ }));
    const picked: ThemeSettings = onChange.mock.calls[0][0];
    expect(picked.all.background).toBe("#eef6fa");
    const darkBackground = picked.dark.all.background;
    expect(darkBackground === undefined || !isLight(darkBackground)).toBe(true);
  });

  it("“Edit colors for” follows the app when it switches between light and dark", () => {
    const { rerender } = render(editor(EMPTY_THEME, true));
    expect(editingSide()).toContain("🌙 Dark");
    rerender(editor(EMPTY_THEME, false));
    expect(editingSide()).toContain("☀️ Light");
    rerender(editor(EMPTY_THEME, true));
    expect(editingSide()).toContain("🌙 Dark");
  });
});
