import { expect, it } from "vitest";
import { moodDays, shiftDay } from "../src/journal/metrics";
import { normalizeTags } from "../src/journal/tags";
import { EntrySchema, privateReflection } from "../src/journal/model";
const entry = (mood: "calm" | "low", createdAt: string) =>
  EntrySchema.parse({
    ...privateReflection("A day", mood),
    id: "37f69ed2-66ab-47a7-9a4d-8895d88d9020",
    ownerId: "37f69ed2-66ab-47a7-9a4d-8895d88d9020",
    date: "2026-12-02",
    createdAt,
    text: "A day",
    source: "manual",
  });
it("normalizes and deduplicates typed and AI tags with bounded lengths", () => {
  expect(normalizeTags([" #Music ", "music", "  Good   day ", " "])).toEqual([
    "music",
    "good day",
  ]);
  expect(normalizeTags(["a".repeat(33), "a".repeat(34)])).toEqual([
    "a".repeat(32),
  ]);
  expect(
    normalizeTags(Array.from({ length: 20 }, (_, i) => `tag${i}`)),
  ).toHaveLength(12);
});
it("keeps gaps empty, uses the daily mode, and resolves ties by the latest mood", () => {
  const low = entry("low", "2026-12-02T09:00:00Z"),
    calm = entry("calm", "2026-12-02T10:00:00Z");
  const days = moodDays([calm, low], "2026-12-02", 7);
  expect(days).toHaveLength(7);
  expect(days[0]?.mood).toBeNull();
  expect(days[6]).toEqual({ date: "2026-12-02", mood: "calm", count: 2 });
  expect(moodDays([low, low, calm], "2026-12-02", 7)[6]?.mood).toBe("low");
});
it("rolls ranges across month/year boundaries without device timezone dependence", () => {
  expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
  expect(moodDays([], "2026-12-02", 30)[0]?.date).toBe("2026-11-03");
});
it("persists optional tags without forcing metadata into older pages", () => {
  const page = entry("calm", "2026-12-02T10:00:00Z");
  expect(page.tags).toBeUndefined();
  expect(EntrySchema.parse({ ...page, tags: ["music"] }).tags).toEqual([
    "music",
  ]);
});
