import { beforeEach, afterEach, it, expect, vi } from "vitest";
import {
  EntrySchema,
  privateReflection,
  type DaySummary,
} from "../src/journal/model";
import {
  automaticSummaryDates,
  dayRevision,
  recapsEnabled,
} from "../src/journal/daily";
import {
  automaticRetryWait,
  generateDailySummary,
  resetSummaryFailures,
} from "../src/journal/summaries";
import { summarizeDay, reflect, readAIUsage, AIUsageSchema } from "../src/journal/service";

const owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020";
const entry = EntrySchema.parse({
  ...privateReflection("I walked quietly.", "calm"),
  id: owner,
  ownerId: owner,
  date: "2026-12-01",
  timezone: "Asia/Kolkata",
  createdAt: "2026-12-01T10:00:00Z",
  text: "I walked quietly.",
  source: "manual",
});
const mock = vi.hoisted(() => ({
  invoke: vi.fn(),
  generation: 1,
  app: {
    data: {
      ownerId: "",
      preferences: { timezone: "Asia/Kolkata", journalSummaryConsent: true },
    },
  },
  journal: {
    owner: "",
    entries: [] as import("../src/journal/model").Entry[],
    summaries: [] as DaySummary[],
    summarizing: null as string | null,
    summaryError: "",
    saveSummary: vi.fn(),
  },
}));
vi.mock("../src/services/api", () => ({ invokeAuthenticated: mock.invoke }));
vi.mock("../src/services/auth/client", () => ({
  requireSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
  }),
}));
vi.mock("../src/services/auth/context", () => ({
  getAccountGeneration: () => mock.generation,
}));
vi.mock("../src/store/useDaywriteStore", () => ({
  useDaywriteStore: { getState: () => mock.app },
}));
vi.mock("../src/journal/store", () => ({
  useJournal: {
    getState: () => mock.journal,
    setState: (patch: Partial<typeof mock.journal>) =>
      Object.assign(mock.journal, patch),
  },
}));
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T08:00:00Z"));
  vi.stubEnv("EXPO_PUBLIC_AI_MODE", "remote");
  mock.generation = 1;
  mock.app.data.ownerId = owner;
  mock.app.data.preferences.journalSummaryConsent = true;
  Object.assign(mock.journal, {
    owner,
    entries: [entry],
    summaries: [],
    summarizing: null,
    summaryError: "",
  });
  mock.journal.saveSummary.mockReset();
  resetSummaryFailures();
  mock.invoke.mockReset().mockResolvedValue({
    summary: "A quiet walk.",
    suggestion: "Maybe make time for another peaceful moment.",
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
it("passes the user's selected mood and timezone with an entry AI request", async () => {
  await reflect(entry.text, entry.date, owner, "low", "Asia/Kolkata");
  expect(mock.invoke.mock.calls[0]?.[1]).toEqual({
    text: entry.text,
    date: entry.date,
    mood: "low",
    timezone: "Asia/Kolkata",
    context: { spaces: [], pages: [] },
    tags: [],
    existingTags: [],
  });
});
it("reads moment and recap usage through the authenticated account boundary", async () => {
  await readAIUsage(owner);
  expect(mock.invoke).toHaveBeenCalledWith(
    "interpret-journal", { mode: "usage" }, AIUsageSchema, owner,
  );
});
it("accepts database-configured caps and uncapped recaps but rejects incomplete usage", () => {
  const allowances = (["moment", "week", "day", "email"] as const).map((feature) => ({
    paid: true, feature, enabled: true, period: "day", limit_count: feature === "moment" ? 17 : null,
    used: 2, remaining: feature === "moment" ? 15 : null, resets_at: "2026-12-04T00:00:00+00:00",
  }));
  expect(AIUsageSchema.parse({ allowances }).allowances[0]?.remaining).toBe(15);
  expect(AIUsageSchema.safeParse({ allowances: allowances.slice(1) }).success).toBe(false);
  expect(AIUsageSchema.safeParse({ allowances: [allowances[0], ...allowances.slice(0, 3)] }).success).toBe(false);
});
it("stores one completed-day recap with an exact source revision and no duplicate in-flight request", async () => {
  const first = generateDailySummary(owner, entry.date);
  await generateDailySummary(owner, entry.date);
  await first;
  expect(mock.invoke).toHaveBeenCalledTimes(1);
  expect(mock.journal.saveSummary).toHaveBeenCalledWith(
    expect.objectContaining({
      ownerId: owner,
      date: entry.date,
      timezone: "Asia/Kolkata",
      revision: dayRevision([entry]),
    }),
  );
});
it("never saves a recap after an account generation or source-page change", async () => {
  mock.invoke.mockImplementationOnce(async () => {
    mock.generation++;
    return { summary: "Old account.", suggestion: "Rest." };
  });
  await generateDailySummary(owner, entry.date);
  expect(mock.journal.saveSummary).not.toHaveBeenCalled();
  mock.journal.summarizing = null;
  mock.invoke.mockImplementationOnce(async () => {
    mock.journal.entries = [{ ...entry, mood: "low" }];
    return { summary: "Old page.", suggestion: "Rest." };
  });
  await generateDailySummary(owner, entry.date);
  expect(mock.journal.saveSummary).not.toHaveBeenCalled();
  expect(mock.journal.summaryError).toContain("moments changed");
});
it("stops automatic sharing when consent is revoked and exposes actual provider failures", async () => {
  mock.invoke.mockImplementationOnce(async () => {
    mock.app.data.preferences.journalSummaryConsent = false;
    return { summary: "A walk.", suggestion: "Rest." };
  });
  await generateDailySummary(owner, entry.date, true);
  expect(mock.journal.saveSummary).not.toHaveBeenCalled();
  mock.invoke.mockRejectedValueOnce(new Error("Daily AI quota reached."));
  await generateDailySummary(owner, entry.date);
  expect(mock.journal.summaryError).toBe("Daily AI quota reached.");
  expect(mock.journal.summarizing).toBeNull();
});
it("does not produce a partial success if any day batch fails", async () => {
  const pages = [
    { ...entry, text: "x".repeat(8000) },
    { ...entry, text: "y".repeat(8000) },
  ];
  mock.invoke
    .mockResolvedValueOnce({ summary: "First page.", suggestion: "Rest." })
    .mockRejectedValueOnce(new Error("Network interrupted."));
  await expect(
    summarizeDay(pages, entry.date, owner, "Asia/Kolkata"),
  ).rejects.toThrow("Network interrupted.");
  expect(mock.invoke).toHaveBeenCalledTimes(2);
});
it("requires an explicit recap opt-in and only auto-catches up recent completed days", () => {
  expect(recapsEnabled(undefined)).toBe(false);
  expect(recapsEnabled(false)).toBe(false);
  expect(recapsEnabled(true)).toBe(true);
  const day = (date: string) => ({ ...entry, id: crypto.randomUUID(), date });
  const entries = [
    day("2026-11-20"),
    day("2026-11-26"),
    day("2026-12-02"),
    day("2026-12-03"),
  ];
  expect(automaticSummaryDates(entries, [], "2026-12-03")).toEqual([
    "2026-12-02",
    "2026-11-26",
  ]);
});
it("backs off automatic retries after a failure instead of blocking other days", async () => {
  mock.invoke.mockRejectedValueOnce(new Error("Network interrupted."));
  expect(await generateDailySummary(owner, entry.date, true)).toBe(false);
  expect(automaticRetryWait(owner, entry.date)).toBe(60_000);
  expect(automaticRetryWait(owner, "2026-12-02")).toBe(0);
  vi.advanceTimersByTime(60_000);
  expect(automaticRetryWait(owner, entry.date)).toBe(0);
  expect(await generateDailySummary(owner, entry.date, true)).toBe(true);
  expect(automaticRetryWait(owner, entry.date)).toBe(0);
});
