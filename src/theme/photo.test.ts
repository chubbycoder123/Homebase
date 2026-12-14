import { describe, expect, it } from "vitest";
import { paletteFromPixels } from "./photo";
import { isHexColor, isLight } from "./theme";

function pixels(...colors: [number, number, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(colors.flatMap(([r, g, b]) => [r, g, b, 255]));
}

const repeat = <T,>(item: T, count: number): T[] => Array.from({ length: count }, () => item);

describe("paletteFromPixels", () => {
  it("builds the theme around the photo's main color", () => {
    // Mostly ocean blue with a little sand.
    const palette = paletteFromPixels(pixels(...repeat<[number, number, number]>([30, 110, 200], 80), ...repeat<[number, number, number]>([220, 200, 160], 20)));
    const blueIsStrongest = (hex: string) => parseInt(hex.slice(5, 7), 16) > parseInt(hex.slice(1, 3), 16);
    expect(blueIsStrongest(palette.accent)).toBe(true);
    expect(blueIsStrongest(palette.header)).toBe(true);
  });

  it("makes a readable theme: dark header, light background", () => {
    const palette = paletteFromPixels(pixels(...repeat<[number, number, number]>([200, 40, 60], 50)));
    expect(Object.values(palette).every(isHexColor)).toBe(true);
    expect(isLight(palette.header)).toBe(false);
    expect(isLight(palette.background)).toBe(true);
  });

  it("gives a gray photo a calm gray theme instead of a random color", () => {
    const palette = paletteFromPixels(pixels(...repeat<[number, number, number]>([128, 128, 128], 50), ...repeat<[number, number, number]>([20, 20, 20], 50)));
    expect(palette.accent).toBe("#475569");
  });
});
