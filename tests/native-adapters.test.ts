import { describe, it, expect, vi } from "vitest";

import { notificationService } from "../src/services/notifications";
import {
  buildWidgetSnapshot,
  buildJournalWidget,
  updateWidgetSnapshot,
  clearWidgetSnapshot,
} from "../src/services/widgets";
import { defaultPreferences } from "../src/core/engine";
import { defaultSchedule, localDate, addDays } from "../src/core/schedule";
import type { Journey, Mission } from "../src/core/types";

const mocks = vi.hoisted(() => ({
  scheduled: vi.fn(async () => "scheduled"),
  cancel: vi.fn(async () => undefined),
  getAll: vi.fn(async (): Promise<{ identifier: string }[]> => []),
  snapshot: vi.fn(async (_json: string) => undefined),
  clearSnapshot: vi.fn(async () => undefined),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: mocks.getAll,
  cancelScheduledNotificationAsync: mocks.cancel,
  scheduleNotificationAsync: mocks.scheduled,
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: vi.fn(async () => ({
    granted: true,
    status: "granted",
  })),
  SchedulableTriggerInputTypes: { DATE: "date" },
}));
vi.mock("../modules/daywrite-widgets", () => ({
  default: {
    updateSnapshot: mocks.snapshot,
    clearSnapshot: mocks.clearSnapshot,
  },
}));

const journey = {
  id: "journey-1",
  title: "Read a book",
  status: "active",
  category: "reading",
  schedule: defaultSchedule("UTC"),
  milestones: [],
  currentValue: 2,
  targetValue: 10,
  unit: "chapters",
} as unknown as Journey;
const mission = {
  id: "mission-1",
  journeyId: journey.id,
  title: "Read one chapter",
  date: addDays(localDate(new Date(), "UTC"), 1),
  minutes: 20,
  status: "scheduled",
} as Mission;

describe("native adapter integration with mocked platform SDKs", () => {
  it("does not recreate a reminder after logout invalidates in-flight synchronization", async () => {
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    mocks.getAll.mockImplementationOnce(async () => {
      entered();
      await blocked;
      return [];
    });
    const preferences = {
      ...defaultPreferences(),
      timezone: "UTC",
      notifications: true,
    };
    const syncing = notificationService.synchronize(
      [journey],
      [mission],
      preferences,
    );
    await started;
    const clearing = notificationService.clear();
    release();
    await Promise.all([syncing, clearing]);
    expect(mocks.scheduled).not.toHaveBeenCalled();
  });
  it("projects only widget fields and denies premium appearance without server validation", () => {
    const decorated = {
      ...journey,
      notes: "a private reflection",
      token: "secret",
    };
    const snapshot = buildWidgetSnapshot(
      [decorated],
      [mission],
      {
        pro: true,
        source: "none",
        expiresAt: "2099-01-01T00:00:00Z",
        verifiedAt: null,
      },
      "UTC",
      journey.id,
    );
    expect(snapshot.selectedJourneyId).toBe(journey.id);
    expect(snapshot.pro).toBe(false);
    expect(snapshot.journal?.moodsByDay).toBeUndefined();
    expect(JSON.stringify(snapshot)).not.toContain("private reflection");
    expect(JSON.stringify(snapshot)).not.toContain("secret");
  });
  it("clears pending widget snapshots before a later account can update them", async () => {
    const snapshot = buildWidgetSnapshot(
      [journey],
      [mission],
      { pro: false, source: "none", expiresAt: null, verifiedAt: null },
      "UTC",
    );
    const outdated = updateWidgetSnapshot(snapshot);
    const clear = clearWidgetSnapshot();
    await Promise.all([outdated, clear]);
    expect(mocks.snapshot).not.toHaveBeenCalled();
    expect(mocks.clearSnapshot).toHaveBeenCalledTimes(1);
    await updateWidgetSnapshot({ ...snapshot, journeys: [], missions: [] });
    expect(mocks.snapshot).toHaveBeenCalledTimes(1);
    const last = JSON.parse(mocks.snapshot.mock.calls[0]?.[0] ?? "{}") as {
      journeys: unknown[];
    };
    expect(last.journeys).toEqual([]);
  });
});

it("projects only owner-scoped widget counts and keeps expired Pro locked", () => {
  const entry = {
    date: "2026-12-04",
    ownerId: "owner",
    text: "private words",
    mood: "calm",
  } as import("../src/journal/model").Entry;
  const snapshot = buildJournalWidget(
    "2026-12-04",
    "UTC",
    [entry, { ...entry, ownerId: "other" }],
    [],
    "owner",
    {
      pro: true,
      source: "server",
      verifiedAt: "2020-01-01T00:00:00Z",
      expiresAt: "2020-02-01T00:00:00Z",
    },
  );
  expect(snapshot.journal?.moments).toEqual({ "2026-12-04": 1 });
  expect(snapshot.journal?.routine["2026-12-05"]).toEqual({
    planned: 0,
    done: 0,
  });
  expect(snapshot.pro).toBe(false);
  expect(snapshot.journal?.moodsByDay).toBeUndefined();
  expect(JSON.stringify(snapshot)).not.toContain("private words");
});

it("keeps seven days of mood counts and habit totals for verified Pro widgets", () => {
  const entry = (
    date: string,
    mood: "calm" | "joyful" | null,
    ownerId = "owner",
  ) =>
    ({
      date,
      mood,
      ownerId,
      text: "private words",
    }) as import("../src/journal/model").Entry;
  const snapshot = buildJournalWidget(
    "2026-12-04",
    "UTC",
    [
      entry("2026-11-27", "calm"),
      entry("2026-11-28", "joyful"),
      entry("2026-12-04", null),
      entry("2026-12-04", "calm", "other"),
    ],
    [],
    "owner",
    {
      pro: true,
      source: "server",
      verifiedAt: new Date().toISOString(),
      expiresAt: "2099-12-31T00:00:00Z",
    },
  );
  expect(snapshot.journal?.moodsByDay).toEqual({ "2026-11-28": { joyful: 1 } });
  expect(snapshot.journal?.routine["2026-11-28"]).toEqual({
    planned: 0,
    done: 0,
  });
  expect(JSON.stringify(snapshot)).not.toContain("private words");
});
