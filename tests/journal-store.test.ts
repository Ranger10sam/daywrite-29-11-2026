import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { useJournal } from "../src/journal/store";
import { EntrySchema, privateReflection } from "../src/journal/model";
import { habitDefinitions } from "../src/journal/habits";
const owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020";
const mock = vi.hoisted(() => ({
  write: vi.fn(),
  app: {
    data: { ownerId: "", preferences: { timezone: "Asia/Kolkata" } },
    entitlement: {
      pro: false,
      source: "none",
      verifiedAt: null as string | null,
      expiresAt: null as string | null,
    },
  },
}));
vi.mock("../src/store/useDaywriteStore", () => ({
  useDaywriteStore: { getState: () => mock.app },
}));
vi.mock("../src/journal/repository", () => ({
  writeEntry: mock.write,
  readEntries: async () => [],
  readSummaries: async () => [],
  removeEntry: vi.fn(),
  writeSummary: vi.fn(),
}));
vi.mock("../src/journal/habitRepository", () => ({
  readHabitRecords: async () => [],
  writeHabitRecord: async () => {},
}));
const entry = (date: string) =>
  EntrySchema.parse({
    ...privateReflection("My day.", "calm"),
    id: owner,
    ownerId: owner,
    date,
    createdAt: "2026-12-01T18:29:00Z",
    text: "My day.",
    source: "manual",
  });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T18:29:00Z"));
  mock.app.data.ownerId = owner;
  Object.assign(mock.app.entitlement, {
    pro: false,
    source: "none",
    verifiedAt: null,
    expiresAt: null,
  });
  mock.write.mockReset().mockResolvedValue(undefined);
  useJournal.setState({
    owner,
    entries: [],
    habitRecords: [],
    summaries: [],
    error: "",
    summaryError: "",
    summarizing: null,
  });
});
afterEach(() => vi.useRealTimers());
it("edits only today's tags while preserving words, mood and activity metadata", async () => {
  const original = { ...entry("2026-12-01"), completedSpaceIds: [] };
  await useJournal.getState().save(original);
  await useJournal
    .getState()
    .updateTags(owner, original.id, [" #Music ", "music"]);
  expect(useJournal.getState().entries[0]).toMatchObject({
    text: original.text,
    mood: original.mood,
    tags: ["music"],
    completedSpaceIds: [],
  });
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  await expect(
    useJournal.getState().updateTags(owner, original.id, ["later"]),
  ).rejects.toThrow("Only today's tags");
});
it("atomically stores selected completions and preserves them on save retry", async () => {
  const habit = {
    ...entry("2026-12-01"),
    space: {
      title: "Sing",
      cue: "After tea",
      kind: "habit" as const,
      date: "2026-12-01",
      time: "19:00",
      notify: false,
      active: true,
    },
  };
  await useJournal.getState().save(habit);
  const completed = {
    ...entry("2026-12-01"),
    id: "192253b8-4919-44c5-9373-2c365c8ad177",
    completedSpaceIds: [habit.id, "293253b8-4919-44c5-9373-2c365c8ad178"],
  };
  await useJournal.getState().save(completed);
  await useJournal.getState().save(completed);
  expect(
    useJournal.getState().entries.find((e) => e.id === completed.id)
      ?.completedSpaceIds,
  ).toEqual([habit.id]);
  expect(useJournal.getState().entries).toHaveLength(2);
});
it("pausing an activity keeps its page and rejects another account's changes", async () => {
  const habit = {
    ...entry("2026-12-01"),
    space: {
      title: "Sing",
      cue: "After tea",
      kind: "habit" as const,
      date: "2026-12-01",
      time: "19:00",
      notify: false,
      active: true,
    },
  };
  await useJournal.getState().save(habit);
  const paused = {
    ...habitDefinitions([habit], [], owner)[0]!,
    pauses: [{ from: habit.date }],
  };
  await useJournal.getState().saveHabitRecord(paused);
  expect(useJournal.getState().habitRecords).toEqual([paused]);
  expect(useJournal.getState().entries[0]?.text).toBe(habit.text);
  mock.app.data.ownerId = "192253b8-4919-44c5-9373-2c365c8ad177";
  await expect(
    useJournal.getState().saveHabitRecord({ ...paused, pauses: [] }),
  ).rejects.toThrow("account changed");
});
it("keeps a habit and its linked check-off after deleting the source pages", async () => {
  const source = {
    ...entry("2026-12-01"),
    space: {
      title: "Sing",
      cue: "",
      kind: "habit" as const,
      date: "2026-12-01",
      time: "19:00",
      notify: false,
      active: true,
    },
  };
  const log = {
    ...entry("2026-12-01"),
    id: "192253b8-4919-44c5-9373-2c365c8ad177",
    completedSpaceIds: [source.id],
  };
  await useJournal.getState().save(source);
  await useJournal.getState().save(log);
  await useJournal.getState().remove(owner, source.id);
  await useJournal.getState().remove(owner, log.id);
  expect(useJournal.getState().entries).toEqual([]);
  expect(useJournal.getState().habitRecords).toEqual([
    expect.objectContaining({ kind: "definition", id: source.id }),
    expect.objectContaining({
      kind: "completion",
      habitId: source.id,
      done: true,
    }),
  ]);
});
it("revalidates the timezone's current day at the actual save, not when the editor opened", async () => {
  await useJournal.getState().save(entry("2026-12-01"));
  expect(mock.write).toHaveBeenCalledWith(
    expect.objectContaining({ timezone: "Asia/Kolkata" }),
  );
  vi.setSystemTime(new Date("2026-12-01T18:30:00Z"));
  await expect(useJournal.getState().save(entry("2026-12-01"))).rejects.toThrow(
    "Past-date logging requires Pro",
  );
  expect(mock.write).toHaveBeenCalledTimes(1);
});
it("accepts past dates only with unexpired server-verified Pro and never accepts future dates", async () => {
  const past = entry("2026-11-30");
  await expect(useJournal.getState().save(past)).rejects.toThrow(
    "requires Pro",
  );
  Object.assign(mock.app.entitlement, {
    pro: true,
    source: "server",
    verifiedAt: "2026-11-30T00:00:00Z",
    expiresAt: "2026-12-31T00:00:00Z",
  });
  await useJournal.getState().save(past);
  await expect(useJournal.getState().save(entry("2026-12-02"))).rejects.toThrow(
    "Future moments",
  );
  mock.app.entitlement.expiresAt = "2026-12-01T00:00:00Z";
  await expect(useJournal.getState().save(past)).rejects.toThrow(
    "requires Pro",
  );
  expect(mock.write).toHaveBeenCalledTimes(1);
});
