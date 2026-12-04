import { buildJournalWidget } from "../src/services/widgets";
import { describe, expect, it, vi } from "vitest";
import { companionContext, groundedCompanion } from "../src/journal/companion";
import {
  completionId,
  habitCompletion,
  habitDefinitions,
  habitWeek,
  habitStreak,
  scheduledOn,
  type Habit,
  type HabitCompletion,
} from "../src/journal/habits";
import { EntrySchema, privateReflection } from "../src/journal/model";

const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const id = "10000000-0000-4000-8000-000000000010";
const habit: Habit = {
  kind: "definition",
  id,
  ownerId: owner,
  date: "2026-11-30",
  space: {
    title: "Read a page",
    cue: "After tea",
    kind: "habit",
    active: true,
    date: "2026-11-30",
    time: "19:00",
    notify: false,
    weekdays: [1, 3, 5],
  },
  pauses: [],
  schedules: [],
};
const page = (ownerId = owner, createdAt = "2026-11-30T10:00:00Z") =>
  EntrySchema.parse({
    ...privateReflection("I read a page.", "calm"),
    ownerId,
    date: "2026-11-30",
    createdAt,
    id: "10000000-0000-4000-8000-000000000011",
    text: "I read a page.",
    source: "manual",
    completedSpaceIds: [id],
  });
const mark: HabitCompletion = {
  kind: "completion",
  id: completionId(habit, "2026-11-30"),
  habitId: id,
  ownerId: owner,
  date: "2026-11-30",
  done: true,
  updatedAt: "2026-11-30T11:00:00Z",
};

describe("journal habit history", () => {
  it("preserves a legacy habit ID and lets an independent record override the source page", () => {
    const source = { ...page(), id, space: habit.space };
    expect(habitDefinitions([source], [], owner)[0]?.id).toBe(id);
    const archived = { ...habit, archivedOn: "2026-12-01" };
    expect(habitDefinitions([source], [archived], owner)).toEqual([archived]);
    expect(habitDefinitions([], [archived], owner)).toEqual([archived]);
    expect(habitDefinitions([source], [archived], other)).toEqual([]);
  });

  it("counts manual and journal completion once and honors undo until a subsequent log", () => {
    expect(
      habitCompletion(habit, [page(), page(other)], [mark], "2026-11-30")
        .linked,
    ).toHaveLength(1);
    const undone = { ...mark, done: false };
    expect(habitCompletion(habit, [page()], [undone], "2026-11-30").done).toBe(
      false,
    );
    expect(
      habitCompletion(
        habit,
        [page(owner, "2026-11-30T12:00:00Z")],
        [undone],
        "2026-11-30",
      ).done,
    ).toBe(true);
    expect(habitCompletion(habit, [page(other)], [], "2026-11-30").done).toBe(
      false,
    );
  });

  it("preserves old schedules and excludes days off during a dated pause", () => {
    const edited = {
      ...habit,
      space: { ...habit.space, weekdays: [2, 4, 6] },
      schedules: [
        { from: "2026-11-30", weekdays: [1, 3, 5] },
        { from: "2026-12-03", weekdays: [2, 4, 6] },
      ],
      pauses: [{ from: "2026-12-01", until: "2026-12-04" }],
    };
    const week = habitWeek(
      edited,
      [page()],
      [mark],
      "2026-11-30",
      "2026-12-06",
    );
    expect(week.filter((day) => day.planned).map((day) => day.date)).toEqual([
      "2026-11-30",
      "2026-12-05",
    ]);
    expect(week.filter((day) => day.paused)).toHaveLength(3);
    expect(week.filter((day) => day.done)).toHaveLength(1);
    expect(scheduledOn(edited, "2026-12-05")).toBe(true);
  });

  it("keeps one-time completion identity when rescheduled and blocks off-day AI matching", () => {
    const once = { ...habit, space: { ...habit.space, kind: "once" as const } };
    expect(completionId(once, "2026-11-30")).toBe(
      completionId(once, "2026-12-05"),
    );
    const context = companionContext([], owner, "2026-12-01", [habit]);
    const reflection = groundedCompanion(
      {
        matches: [{ id, evidence: "I read a page" }],
        suggestion: { title: "Read a page", reason: "", cue: "" },
        revisit: null,
      },
      context,
      "I read a page.",
    );
    expect(reflection).toEqual({
      matches: [],
      suggestion: null,
      revisit: null,
    });
  });
});

it("keeps a streak across rest days, pauses and the open day, and breaks on a missed scheduled day", () => {
  const paused = {
    ...habit,
    pauses: [{ from: "2026-12-02", until: "2026-12-04" }],
  };
  expect(habitStreak(paused, [page()], [mark], "2026-12-04")).toBe(1);
  expect(habitStreak(paused, [page()], [mark], "2026-12-05")).toBe(0);
  expect(
    habitStreak(paused, [page()], [{ ...mark, done: false }], "2026-12-04"),
  ).toBe(0);
});

it("keeps a deleted legacy habit out of the library after sync", () => {
  const legacy = { ...page(), id, space: habit.space };
  expect(
    habitDefinitions([legacy], [{ ...habit, deleted: true }], owner),
  ).toEqual([]);
});

it("syncs widget counts with the same linked completions and undo rules as the timeline", () => {
  const day = habit.date;
  const entitlement = {
    pro: false,
    source: "none" as const,
    verifiedAt: null,
    expiresAt: null,
  };
  const build = (records: Parameters<typeof buildJournalWidget>[3]) =>
    buildJournalWidget(day, "UTC", [page()], records, owner, entitlement)
      .journal!;
  expect(build([habit, mark]).routine[day]).toEqual({ planned: 1, done: 1 });
  expect(build([habit, { ...mark, done: false }]).routine[day]).toEqual({
    planned: 1,
    done: 0,
  });
  expect(build([habit]).routine["2026-12-01"]).toEqual({ planned: 0, done: 0 });
  expect(build([{ ...habit, deleted: true }]).routine[day]).toEqual({
    planned: 0,
    done: 0,
  });
});

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
