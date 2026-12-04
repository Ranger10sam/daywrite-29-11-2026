import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { syncSpaceReminders } from "../src/journal/spaceReminders";
import { EntrySchema, privateReflection } from "../src/journal/model";
const mock = vi.hoisted(() => ({
  list: vi.fn(),
  cancel: vi.fn(),
  schedule: vi.fn(),
  permission: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: mock.list,
  cancelScheduledNotificationAsync: mock.cancel,
  scheduleNotificationAsync: mock.schedule,
  getPermissionsAsync: mock.permission,
  SchedulableTriggerInputTypes: {
    DATE: "date",
    DAILY: "daily",
    WEEKLY: "weekly",
  },
}));
const owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020";
const make = () =>
  EntrySchema.parse({
    ...privateReflection("Sing", "calm"),
    id: owner,
    ownerId: owner,
    text: "Sing",
    source: "ai",
    date: "2026-12-01",
    createdAt: "2026-12-01T08:00:00Z",
    space: {
      title: "Sing",
      cue: "After tea",
      kind: "habit",
      date: "2026-12-01",
      time: "19:00",
      notify: true,
      active: true,
    },
  });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T08:00:00Z"));
  vi.clearAllMocks();
  mock.permission.mockResolvedValue({ granted: true });
  mock.list.mockResolvedValue([
    { identifier: "space:old-owner:old" },
    { identifier: "unrelated" },
  ]);
});
afterEach(() => vi.useRealTimers());
it("replaces only its own reminders and schedules a recurring native trigger", async () => {
  await syncSpaceReminders([make()], owner, "2026-12-01");
  expect(mock.cancel).toHaveBeenCalledWith("space:old-owner:old");
  expect(mock.cancel).not.toHaveBeenCalledWith("unrelated");
  expect(mock.schedule).toHaveBeenCalledWith(
    expect.objectContaining({
      identifier: `space:${owner}:${owner}`,
      content: expect.objectContaining({ title: "Sing", body: "After tea" }),
      trigger: expect.objectContaining({ type: "daily", hour: 19, minute: 0 }),
    }),
  );
});
it("does not schedule paused, foreign, completed one-time, or permission-denied reminders", async () => {
  const paused = make();
  paused.space!.active = false;
  const foreign = make();
  foreign.ownerId = "192253b8-4919-44c5-9373-2c365c8ad177";
  const once = make();
  once.space!.kind = "once";
  const completion = {
    ...make(),
    id: "293253b8-4919-44c5-9373-2c365c8ad178",
    space: undefined,
    completedSpaceIds: [owner],
  };
  await syncSpaceReminders([paused, foreign], owner, "2026-12-01");
  await syncSpaceReminders([once, completion], owner, "2026-12-01");
  mock.permission.mockResolvedValue({ granted: false });
  await syncSpaceReminders([make()], owner, "2026-12-01");
  expect(mock.schedule).not.toHaveBeenCalled();
});
it("uses weekday reminders and starts dated pauses back up on the planned schedule", async () => {
  const page = make();
  const space = { ...page.space!, weekdays: [1, 3] };
  await syncSpaceReminders([{ ...page, space }], owner, "2026-12-01");
  expect(
    mock.schedule.mock.calls.map(([item]) => item.trigger.weekday),
  ).toEqual([2, 4]);
  mock.schedule.mockClear();
  await syncSpaceReminders([], owner, "2026-12-01", [
    {
      kind: "definition",
      id: page.id,
      ownerId: owner,
      date: page.date,
      space,
      schedules: [],
      pauses: [{ from: "2026-12-01", until: "2026-12-03" }],
    },
  ]);
  expect(mock.schedule.mock.calls[0]?.[0].identifier).toContain("2026-12-07");
  expect(
    mock.schedule.mock.calls.every(([item]) => item.trigger.type === "date"),
  ).toBe(true);
});

it("uses the one-time action and reminder time when no cue or goal was supplied", async () => {
  const entry = make();
  const space = {
    ...entry.space!,
    kind: "once" as const,
    title: "Return my book",
    cue: "",
  };
  await syncSpaceReminders([{ ...entry, space }], owner, entry.date);
  expect(mock.schedule).toHaveBeenCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({
        title: "Return my book",
        body: "One-time reminder · 19:00",
      }),
      trigger: expect.objectContaining({ type: "date" }),
    }),
  );
});
