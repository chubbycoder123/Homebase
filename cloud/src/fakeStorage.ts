import type { DataStorage } from "./dataStore";

// A stand-in for a Durable Object's storage.
export function fakeStorage(): DataStorage {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return map.get(key) as T | undefined;
    },
    async put(entries: Record<string, unknown>) {
      for (const [key, value] of Object.entries(entries)) map.set(key, structuredClone(value));
    },
    async list<T>({ prefix }: { prefix: string }) {
      return new Map([...map].filter(([key]) => key.startsWith(prefix)) as [string, T][]);
    },
  };
}
