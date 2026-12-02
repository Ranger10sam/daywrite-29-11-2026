import { beforeEach, expect, it, vi } from "vitest";
import {
  queueHabitMutation,
  queueJournalMutation,
  syncHabitsCloud,
  syncJournalCloud,
} from "../src/journal/cloud";
import type { HabitRecord } from "../src/journal/habits";
import { EntrySchema } from "../src/journal/model";

const mock = vi.hoisted(() => ({
  owner: "b4f05e71-7dba-4151-807b-89c3186e4995",
  local: new Map<string, { id: string }>(),
  remote: new Map<string, { id: string; page: unknown }>(),
  localHabits: new Map<string, { id: string }>(),
  remoteHabits: new Map<string, { id: string; page: unknown }>(),
  metadata: new Map<string, string>(),
}));
vi.mock("../src/services/auth/context", () => ({
  getOfflineAccount: async () => ({ ownerId: mock.owner }),
}));
vi.mock("../src/services/drafts", () => ({
  draftStorage: {
    getItem: async (key: string) => mock.metadata.get(key),
    setItem: async (key: string, value: string) =>
      mock.metadata.set(key, value),
  },
}));
vi.mock("../src/journal/repository", () => ({
  readEntries: async () => [...mock.local.values()],
  writeEntry: async (entry: { id: string }) => mock.local.set(entry.id, entry),
  removeEntry: async (_owner: string, id: string) => mock.local.delete(id),
}));
vi.mock("../src/journal/habitRepository", () => ({
  readHabitRecords: async () => [...mock.localHabits.values()],
  writeHabitRecord: async (record: { id: string }) =>
    mock.localHabits.set(record.id, record),
  removeHabitRecord: async (_owner: string, id: string) =>
    mock.localHabits.delete(id),
}));
vi.mock("../src/services/auth/client", () => ({
  getSupabase: () => ({
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: mock.owner } } },
      }),
    },
    rpc: (
      name: string,
      { page_id, page_value }: { page_id: string; page_value: unknown },
    ) => ({
      abortSignal: async () => {
        const target =
          name === "write_journal_habit_record"
            ? mock.remoteHabits
            : mock.remote;
        target.set(page_id, { id: page_id, page: page_value });
        return { error: null };
      },
    }),
    from: (table: string) => {
      const target =
        table === "journal_habit_records" ? mock.remoteHabits : mock.remote;
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: () => query,
        abortSignal: async () => ({
          data: [...target.values()],
          error: null,
        }),
        upsert: (rows: { id: string; page: unknown }[]) => ({
          abortSignal: async () => {
            for (const row of rows)
              if (!target.has(row.id)) target.set(row.id, row);
            return { error: null };
          },
        }),
      };
      return query;
    },
  }),
}));
const entry = EntrySchema.parse({
  id: "42b63fee-c190-40fc-885c-e9c5128de889",
  ownerId: mock.owner,
  date: "2026-12-02",
  createdAt: "2026-12-02T04:00:00.000Z",
  title: "Early walk",
  summary: "",
  text: "I walked in the park.",
  mood: "calm",
  emotions: [],
  events: [],
  learnings: [],
  source: "manual",
  tags: ["walk"],
});
beforeEach(() => {
  mock.metadata.clear();
  mock.local.clear();
  mock.remote.clear();
  mock.localHabits.clear();
  mock.remoteHabits.clear();
});
it("restores a standalone habit on a fresh installation without its source page", async () => {
  const habit: HabitRecord = {
    kind: "definition",
    id: entry.id,
    ownerId: mock.owner,
    date: entry.date,
    schedules: [],
    pauses: [],
    space: {
      title: "Take a walk",
      cue: "After breakfast",
      kind: "habit",
      date: entry.date,
      time: "08:00",
      active: true,
      notify: false,
      weekdays: [1, 3, 5],
    },
  };
  await queueHabitMutation(mock.owner, habit.id, habit.date, habit);
  await syncHabitsCloud(mock.owner);
  mock.localHabits.clear();
  mock.metadata.clear();
  expect(await syncHabitsCloud(mock.owner)).toEqual([habit]);
  expect(await syncHabitsCloud("other-account")).toBeNull();
});

it("backs up an existing device page and restores it after the device cache is cleared", async () => {
  mock.local.set(entry.id, entry);
  await syncJournalCloud(mock.owner);
  mock.metadata.clear();
  mock.local.clear();
  expect(await syncJournalCloud(mock.owner)).toEqual([entry]);
});
it("flushes offline edits and does not re-upload a deleted page from a stale cache", async () => {
  await queueJournalMutation(mock.owner, entry.id, entry.date, entry);
  expect(await syncJournalCloud(mock.owner)).toEqual([entry]);
  await queueJournalMutation(mock.owner, entry.id, entry.date, null);
  expect(await syncJournalCloud(mock.owner)).toEqual([]);
  mock.local.set(entry.id, entry);
  expect(await syncJournalCloud(mock.owner)).toEqual([]);
  expect(await syncJournalCloud("other-account")).toBeNull();
});
