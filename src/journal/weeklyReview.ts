import { habitDefinitions, type HabitRecord, habitWeek } from "./habits.ts";
import { dayRevision } from "./daily.ts";
import type { Entry } from "./model.ts";

export function weeklyReview(
  entries: Entry[],
  records: HabitRecord[],
  owner: string,
  start: string,
  end: string,
) {
  const weekEntries = entries.filter(
    (entry) =>
      entry.ownerId === owner && entry.date >= start && entry.date <= end,
  );
  const groups = new Map<string, Entry[]>();
  for (const entry of weekEntries) {
    groups.set(entry.date, [...(groups.get(entry.date) ?? []), entry]);
  }
  const definitions = habitDefinitions(entries, records, owner).filter(
    (habit) => habit.space.kind === "habit",
  );
  const logged = definitions
    .map((habit) => {
      const days = habitWeek(habit, entries, records, start, end);
      return {
        id: habit.id,
        title: habit.space.title,
        planned: days.filter((day) => day.planned).map((day) => day.date),
        done: days.filter((day) => day.done).map((day) => day.date),
      };
    })
    .filter((habit) => habit.planned.length)
    .sort(
      (a, b) => b.done.length - a.done.length || a.id.localeCompare(b.id),
    );
  const signals = {
    days: [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, pages]) => ({
        date,
        pages: pages.length,
        moods: [
          ...new Set(
            pages.flatMap((entry) => (entry.mood ? [entry.mood] : [])),
          ),
        ].sort(),
        notes: [...pages]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 3)
          .map((entry) => (entry.summary || entry.text).slice(0, 240)),
      })),
    habits: logged.slice(0, 30),
  };
  return {
    facts: {
      dates: groups.size,
      completed: logged.reduce((n, habit) => n + habit.done.length, 0),
    },
    signals,
    revision: dayRevision(weekEntries) + JSON.stringify(signals.habits),
    editableIds: new Set(
      definitions
        .filter((habit) => !habit.archivedOn)
        .map((habit) => habit.id),
    ),
  };
}
