import { z } from "zod";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { SpaceSchema } from "./companionModel.ts";
import { shiftDay } from "./metrics.ts";
import type { Entry } from "./model.ts";

const weekdays = z.array(z.number().int().min(0).max(6)).min(1).max(7);
export const HabitDraftSchema = SpaceSchema;
export type HabitDraft = z.infer<typeof HabitDraftSchema>;
export const HabitRecordSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("definition"),
    sourceEntryId: z.uuid().optional(),
    id: z.uuid(),
    ownerId: z.uuid(),
    date: z.iso.date(),
    space: HabitDraftSchema,
    deleted: z.literal(true).optional(),
    archivedOn: z.iso.date().optional(),
    pauses: z
      .array(z.object({ from: z.iso.date(), until: z.iso.date().optional() }))
      .max(1000),
    schedules: z
      .array(z.object({ from: z.iso.date(), weekdays: weekdays.optional() }))
      .max(1000),
  }),
  z.object({
    kind: z.literal("completion"),
    id: z.uuid(),
    ownerId: z.uuid(),
    habitId: z.uuid(),
    date: z.iso.date(),
    done: z.boolean(),
    updatedAt: z.iso.datetime(),
  }),
]);
export type HabitRecord = z.infer<typeof HabitRecordSchema>;
export type Habit = Extract<HabitRecord, { kind: "definition" }>;
export type HabitCompletion = Extract<HabitRecord, { kind: "completion" }>;

// Accepted AI drafts are committed with their source page. A standalone record
// keeps the same ID when edited or when that source page is deleted.
export function habitDefinitions(
  entries: Entry[],
  records: HabitRecord[],
  owner: string,
) {
  const definitions = new Map<string, Habit>();
  for (const entry of entries) {
    if (entry.ownerId !== owner || !entry.space) continue;
    definitions.set(entry.id, {
      kind: "definition",
      id: entry.id,
      ownerId: owner,
      date: entry.space.date,
      space: entry.space,
      pauses: entry.space.active ? [] : [{ from: entry.space.date }],
      schedules: [],
    });
  }
  for (const record of records)
    if (record.ownerId === owner && record.kind === "definition")
      definitions.set(record.id, record);
  return [...definitions.values()].filter((h) => !h.deleted);
}

export function weekdaysOn(habit: Habit, date: string) {
  const schedule = [...habit.schedules]
    .reverse()
    .find((item) => item.from <= date);
  return schedule ? schedule.weekdays : habit.space.weekdays;
}

export function isPaused(habit: Habit, date: string) {
  return habit.pauses.some(
    ({ from, until }) => from <= date && (!until || date < until),
  );
}

export function scheduledOn(habit: Habit, date: string) {
  if (
    date < habit.date ||
    (habit.archivedOn && date >= habit.archivedOn) ||
    isPaused(habit, date)
  )
    return false;
  if (habit.space.kind === "once") return date === habit.space.date;
  const selected = weekdaysOn(habit, date);
  return (
    !selected || selected.includes(new Date(date + "T12:00:00Z").getUTCDay())
  );
}

export function completionId(habit: Habit, date: string) {
  const hash = bytesToHex(
    sha256(
      new TextEncoder().encode(
        habit.id + ":" + (habit.space.kind === "once" ? "once" : date),
      ),
    ),
  );
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function habitCompletion(
  habit: Habit,
  entries: Entry[],
  records: HabitRecord[],
  date: string,
) {
  const id = completionId(habit, date);
  const record = records.find(
    (r): r is HabitCompletion =>
      r.kind === "completion" && r.ownerId === habit.ownerId && r.id === id,
  );
  const linked = entries.filter(
    (entry) =>
      entry.ownerId === habit.ownerId &&
      entry.completedSpaceIds?.includes(habit.id) &&
      (habit.space.kind === "once" || entry.date === date) &&
      (!record ||
        record.done ||
        Date.parse(entry.createdAt) > Date.parse(record.updatedAt)),
  );
  return {
    done: Boolean(record?.done || linked.length),
    linked,
    date: record?.done ? record.date : linked[0]?.date,
  };
}

export function habitsForDate(
  entries: Entry[],
  records: HabitRecord[],
  owner: string,
  date: string,
) {
  return habitDefinitions(entries, records, owner)
    .filter(
      (h) =>
        scheduledOn(h, date) ||
        (h.space.kind === "once" &&
          h.space.date <= date &&
          !isPaused(h, date) &&
          (!h.archivedOn || h.archivedOn > date)),
    )
    .map((h) => ({
      ...h.space,
      id: h.id,
      done: habitCompletion(h, entries, records, date).done,
    }));
}

export function weekStart(date: string) {
  return shiftDay(date, -((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7));
}

export function habitWeek(
  habit: Habit,
  entries: Entry[],
  records: HabitRecord[],
  start: string,
  through: string,
) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftDay(start, index);
    const planned = date <= through && scheduledOn(habit, date);
    const completion =
      date <= through
        ? habitCompletion(habit, entries, records, date)
        : undefined;
    return {
      date,
      planned,
      done: completion?.date === date,
      paused: date <= through && isPaused(habit, date),
    };
  });
}

// Count consecutive scheduled check-ins. An unfinished current day stays open.
export function habitStreak(
  habit: Habit,
  entries: Entry[],
  records: HabitRecord[],
  through: string,
) {
  if (habit.space.kind !== "habit") return 0;
  const completed = new Set([
    ...entries
      .filter(
        (e) =>
          e.ownerId === habit.ownerId &&
          e.completedSpaceIds?.includes(habit.id),
      )
      .map((e) => e.date),
    ...records
      .filter(
        (r) =>
          r.kind === "completion" &&
          r.ownerId === habit.ownerId &&
          r.habitId === habit.id &&
          r.done,
      )
      .map((r) => r.date),
  ]);
  if (!completed.size) return 0;
  const earliest = [...completed].sort()[0]!;
  let streak = 0;
  for (
    let day = through;
    day >= habit.date && day >= earliest;
    day = shiftDay(day, -1)
  ) {
    if (!scheduledOn(habit, day)) continue;
    if (
      completed.has(day) &&
      habitCompletion(habit, entries, records, day).done
    )
      streak++;
    else if (day !== through) break;
  }
  return streak;
}
