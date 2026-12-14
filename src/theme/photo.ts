// Background photos: shrinks a chosen photo so it fits in browser storage, and picks theme
// colors that match it.

import type { ThemeField } from "./theme";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_STORED_CHARACTERS = 1_800_000; // about 1.3 MB of image data
const SIZES = [
  { longestSide: 1920, quality: 0.82 },
  { longestSide: 1440, quality: 0.75 },
  { longestSide: 1024, quality: 0.7 },
];

export type PhotoPalette = Record<ThemeField, string>;

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  if (max === min) {
    return [0, 0, lightness];
  }
  const delta = max - min;
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const hue = max === red ? ((green - blue) / delta + 6) % 6 : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  return [hue * 60, saturation, lightness];
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Finds the photo's strongest color (vivid, not too dark or bright) and builds a theme around it.
// pixels is RGBA data, like canvas getImageData returns.
export function paletteFromPixels(pixels: Uint8ClampedArray): PhotoPalette {
  const BINS = 12;
  const weights = new Array<number>(BINS).fill(0);
  const hueX = new Array<number>(BINS).fill(0);
  const hueY = new Array<number>(BINS).fill(0);
  const saturations = new Array<number>(BINS).fill(0);
  let counted = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    counted++;
    const [hue, saturation, lightness] = rgbToHsl(pixels[i], pixels[i + 1], pixels[i + 2]);
    const weight = saturation * (1 - Math.abs(lightness - 0.5) * 2);
    const bin = Math.floor(hue / (360 / BINS)) % BINS;
    weights[bin] += weight;
    hueX[bin] += Math.cos((hue * Math.PI) / 180) * weight;
    hueY[bin] += Math.sin((hue * Math.PI) / 180) * weight;
    saturations[bin] += saturation * weight;
  }
  const best = weights.indexOf(Math.max(...weights));
  // A mostly gray photo gets a calm slate theme instead of a random color.
  if (counted === 0 || weights[best] < counted * 0.04) {
    return { header: "#1f2937", highlight: "#94a3b8", accent: "#475569", background: "#f3f4f6", card: "#ffffff" };
  }
  const hue = ((Math.atan2(hueY[best], hueX[best]) * 180) / Math.PI + 360) % 360;
  const saturation = saturations[best] / weights[best];
  return {
    header: hslToHex(hue, clamp(saturation, 0.35, 0.6), 0.17),
    highlight: hslToHex(hue, clamp(saturation + 0.2, 0.6, 0.9), 0.58),
    accent: hslToHex(hue, clamp(saturation, 0.45, 0.75), 0.4),
    background: hslToHex(hue, 0.3, 0.95),
    card: "#ffffff",
  };
}

export class PhotoError extends Error {}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new PhotoError("Your browser couldn't open that picture. Try a JPG or PNG (iPhone HEIC photos may not work).");
  }
}

// Returns the photo as a JPEG data: URL small enough to save.
export async function preparePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new PhotoError("That file isn't a picture. Choose a JPG, PNG, or WebP image.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new PhotoError("That picture is over 25 MB. Choose a smaller one.");
  }
  const bitmap = await decode(file);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new PhotoError("Your browser couldn't process that picture.");
  }

  let dataUrl = "";
  for (const { longestSide, quality } of SIZES) {
    const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length <= MAX_STORED_CHARACTERS) break;
  }
  if (dataUrl.length > MAX_STORED_CHARACTERS) {
    throw new PhotoError("That picture is too detailed to save. Try a different one.");
  }

  bitmap.close();
  return dataUrl;
}

// Theme colors that match a saved photo. A small copy is plenty for finding the main colors.
export async function paletteFromPhoto(dataUrl: string): Promise<PhotoPalette> {
  // createImageBitmap, unlike Image.decode(), also works while the page is in a background tab.
  const image = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new PhotoError("Your browser couldn't read the photo's colors.");
  }
  context.drawImage(image, 0, 0, 48, 48);
  image.close();
  return paletteFromPixels(context.getImageData(0, 0, 48, 48).data);
}
