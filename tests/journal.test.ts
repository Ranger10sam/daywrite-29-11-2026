import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import {
  monthDates,
  shiftMonth,
  privateReflection,
  EntrySchema,
  ReflectionSchema,
  journalDateAllowed,
  type DaySummary,
} from "../src/journal/model";
import {
  readEntries,
  writeEntry,
  removeEntry,
  clearEntries,
  readSummaries,
  writeSummary,
} from "../src/journal/repository.web";
import {
  dayRevision,
  pendingSummaryDates,
  reflectionBatches,
} from "../src/journal/daily";
import { localDate } from "../src/core/schedule";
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
  it("uses the journal timezone at midnight and restricts future and Free past logging", () => {
    const now = new Date("2026-12-01T18:30:00Z");
    const india = localDate(now, "Asia/Kolkata");
    const california = localDate(now, "America/Los_Angeles");
    expect(india).toBe("2026-12-02");
    expect(california).toBe("2026-12-01");
    expect(journalDateAllowed("2026-12-01", india, false)).toBe(false);
    expect(journalDateAllowed("2026-12-01", india, true)).toBe(true);
    expect(journalDateAllowed("2026-12-02", california, true)).toBe(false);
    expect(journalDateAllowed("2026-12-02", india, false)).toBe(true);
    expect(journalDateAllowed("2026-02-30", india, true)).toBe(false);
  });
  it("recaps completed days only and invalidates summaries on any source change", () => {
    const e = entry();
    const summary: DaySummary = {
      ownerId: owner,
      date: e.date,
      timezone: "Asia/Kolkata",
      createdAt: e.createdAt,
      revision: dayRevision([e]),
      summary: "A quiet walk.",
      suggestion: "Perhaps take a restful moment tomorrow.",
    };
    expect(pendingSummaryDates([e], [], e.date)).toEqual([]);
    expect(pendingSummaryDates([e], [], "2026-12-02")).toEqual([e.date]);
    expect(pendingSummaryDates([e], [summary], "2026-12-02")).toEqual([]);
    expect(
      pendingSummaryDates([{ ...e, mood: "low" }], [summary], "2026-12-02"),
    ).toEqual([e.date]);
    expect(dayRevision([e, { ...e, id: other }])).toBe(
      dayRevision([{ ...e, id: other }, e]),
    );
  });
  it("keeps every page in bounded recap batches without splitting long Unicode text", () => {
    const pages = Array.from({ length: 205 }, (_, i) => ({
      text: `${i} ${"文".repeat(i === 0 ? 8000 : 20)}`,
    }));
    const batches = reflectionBatches(pages);
    expect(batches.flat()).toEqual(pages);
    expect(
      batches.every(
        (batch) => batch.length <= 100 && JSON.stringify(batch).length < 15000,
      ),
    ).toBe(true);
  });
  it("isolates daily recaps, rejects stale writes and removes deleted-page content from storage", async () => {
    const e = entry();
    const summary: DaySummary = {
      ownerId: owner,
      date: e.date,
      timezone: "Asia/Kolkata",
      createdAt: e.createdAt,
      revision: dayRevision([e]),
      summary: "A quiet walk.",
      suggestion: "Try a restful moment.",
    };
    await writeEntry(e);
    await writeEntry({ ...e, ownerId: other });
    await writeSummary(summary);
    await writeSummary({
      ...summary,
      ownerId: other,
      revision: dayRevision([{ ...e, ownerId: other }]),
    });
    expect(await readSummaries(owner)).toEqual([summary]);
    await writeEntry({ ...e, text: "Something changed." });
    expect(await readSummaries(owner)).toEqual([]);
    await expect(writeSummary(summary)).rejects.toThrow("moments changed");
    const updated = {
      ...summary,
      revision: dayRevision(await readEntries(owner)),
    };
    await writeSummary(updated);
    await removeEntry(owner, e.id);
    expect(await readSummaries(owner)).toEqual([]);
    expect(await readSummaries(other)).toHaveLength(1);
    await clearEntries(other);
    expect(await readSummaries(other)).toEqual([]);
  });
  it("places private writing in events without inventing emotions or lessons", () => {
    expect(privateReflection("I took a walk.", null)).toEqual({
      title: "A moment from today",
      summary: "",
      mood: null,
      emotions: [],
      events: ["I took a walk."],
      learnings: [],
    });
  });
  it("keeps a chosen mood and exact original words", async () => {
    const e = entry();
    await writeEntry(e);
    expect((await readEntries(owner))[0]).toEqual(e);
  });
  it("fills private emotions from the chosen mood and preserves long writing in What happened", () => {
    const text = "A".repeat(8000);
    const reflection = privateReflection(text, "joyful");
    expect(reflection.title).toBe("A moment from today");
    expect(reflection.mood).toBe("joyful");
    expect(reflection.emotions).toEqual(["joyful"]);
    expect(reflection.events).toEqual([text]);
    expect(ReflectionSchema.safeParse(reflection).success).toBe(true);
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
