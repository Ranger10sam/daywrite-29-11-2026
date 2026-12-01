import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import {
  monthDates,
  shiftMonth,
  privateReflection,
  EntrySchema,
  ReflectionSchema,
} from "../src/journal/model";
import {
  readEntries,
  writeEntry,
  removeEntry,
  clearEntries,
} from "../src/journal/repository.web";
const owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020",
  other = "192253b8-4919-44c5-9373-2c365c8ad177";
const entry = () =>
  EntrySchema.parse({
    ...privateReflection("A quiet walk. I noticed the trees.", "calm"),
    id: owner,
    ownerId: owner,
    date: "2026-12-01",
    createdAt: "2026-12-01T08:00:00Z",
    text: "A quiet walk. I noticed the trees.",
    source: "manual",
  });
const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());
describe("journal MVP", () => {
  it("does not invent emotions, events or lessons in a private entry", () => {
    expect(privateReflection("I took a walk.", null)).toEqual({
      title: "I took a walk",
      summary: "",
      mood: null,
      emotions: [],
      events: [],
      learnings: [],
    });
  });
  it("keeps a chosen mood and exact original words", async () => {
    const e = entry();
    await writeEntry(e);
    expect((await readEntries(owner))[0]).toEqual(e);
  });
  it("updates a stable entry id instead of duplicating repeated saves", async () => {
    const e = entry();
    await writeEntry(e);
    await writeEntry({ ...e, title: "An evening walk" });
    expect(await readEntries(owner)).toHaveLength(1);
    expect((await readEntries(owner))[0]?.title).toBe("An evening walk");
  });
  it("isolates reads and deletion by account", async () => {
    await writeEntry(entry());
    await writeEntry({ ...entry(), id: other, ownerId: other });
    await removeEntry(other, owner);
    expect(await readEntries(owner)).toHaveLength(1);
    await clearEntries(owner);
    expect(await readEntries(owner)).toEqual([]);
    expect(await readEntries(other)).toHaveLength(1);
  });
  it("does not display records with the wrong owner in a corrupted account bucket", async () => {
    storage.set(
      `daywrite-journal-v1:${owner}`,
      JSON.stringify([{ ...entry(), ownerId: other }]),
    );
    expect(await readEntries(owner)).toEqual([]);
  });
  it("preserves malformed stored data instead of overwriting it", async () => {
    const k = `daywrite-journal-v1:${owner}`;
    storage.set(k, "broken");
    await expect(readEntries(owner)).rejects.toThrow();
    expect(storage.get(k)).toBe("broken");
  });
  it("builds a Monday-first leap-month calendar without timezone shifts", () => {
    const days = monthDates("2028-02");
    expect(days.slice(0, 2)).toEqual([null, "2028-02-01"]);
    expect(days.filter(Boolean)).toHaveLength(29);
    expect(days.at(-1)).toBe("2028-02-29");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
  it("accepts an uncertain mood and rejects invalid dates and oversized extraction", () => {
    expect(
      ReflectionSchema.parse({ ...privateReflection("A day.", null) }).mood,
    ).toBeNull();
    expect(
      EntrySchema.safeParse({ ...entry(), date: "2026-02-30" }).success,
    ).toBe(false);
    expect(
      ReflectionSchema.safeParse({
        ...privateReflection("A day.", null),
        events: Array(11).fill("event"),
      }).success,
    ).toBe(false);
  });
});
