// Reads HOMEBASE_CLOUD_LINK from .env: the cloud worker's address and key, joined by #, copied from
// ☰ More → 🔔 Reminders → Link another device. It's as private as a password: .env is never
// committed, and nothing that uses this prints it.

import { existsSync, readFileSync } from "node:fs";

export function readCloudLink(): { url: string; key: string } | null {
  if (!existsSync(".env")) return null;
  const line = readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .find((each) => each.startsWith("HOMEBASE_CLOUD_LINK="));
  const [address = "", key = ""] = (line?.slice("HOMEBASE_CLOUD_LINK=".length).trim().replace(/^["']|["']$/g, "") ?? "").split("#");
  try {
    const url = new URL(address);
    return url.protocol === "https:" && /^[A-Za-z0-9]{20,200}$/.test(key) ? { url: url.origin, key } : null;
  } catch {
    return null;
  }
}
