import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "./zip";

// Reads the files back out of a zip by following its central directory, like an unzip tool does.
function unzip(zip: Uint8Array): Record<string, string> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const decoder = new TextDecoder();
  const endAt = zip.length - 22;
  expect(view.getUint32(endAt, true)).toBe(0x06054b50);
  const count = view.getUint16(endAt + 10, true);
  let at = view.getUint32(endAt + 16, true);
  const files: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const localAt = view.getUint32(at + 42, true);
    const name = decoder.decode(zip.subarray(at + 46, at + 46 + nameLength));
    const dataAt = localAt + 30 + view.getUint16(localAt + 26, true);
    const data = zip.subarray(dataAt, dataAt + size);
    expect(crc32(data)).toBe(view.getUint32(at + 16, true));
    files[name] = decoder.decode(data);
    at += 46 + nameLength;
  }
  return files;
}

describe("makeZip", () => {
  it("computes the standard CRC-32 checksum", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("packs files into a zip that unzips to the same files", () => {
    const files = [
      { name: "blocker/manifest.json", content: '{"name": "Focus blocker"}' },
      { name: "blocker/popup.js", content: "console.log('Back to focus 📚');" },
    ];
    expect(unzip(makeZip(files))).toEqual({
      "blocker/manifest.json": '{"name": "Focus blocker"}',
      "blocker/popup.js": "console.log('Back to focus 📚');",
    });
  });
});
