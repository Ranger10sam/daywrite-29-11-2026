import { describe, expect, it } from "vitest";
import { deliveryTestWeek } from "../src/journal/deliveryTestWeek";
import { WeeklySignalsSchema } from "../src/journal/model";

describe("delivery test week", () => {
  it.each([
    ["2026-01-01", "2025-12-22", "2025-12-28"],
    ["2026-12-06", "2026-11-23", "2026-11-29"],
    ["2026-12-07", "2026-11-30", "2026-12-06"],
  ])("uses a fully completed week for %s", (today, first, last) => {
    const signals = WeeklySignalsSchema.parse(deliveryTestWeek(today));
    expect(signals.days[0]?.date).toBe(first);
    expect(signals.days[6]?.date).toBe(last);
    expect(new Set(signals.days.map(d => d.date)).size).toBe(7);
    expect(signals.days.reduce((n, d) => n + d.pages, 0)).toBe(7);
    for (const habit of signals.habits) {
      expect(habit.planned).toHaveLength(3);
      expect(habit.done).toHaveLength(2);
      expect(habit.done.every(d => habit.planned.includes(d))).toBe(true);
    }
    expect(signals.habits[0]?.done).toEqual([signals.days[0]?.date, signals.days[4]?.date]);
    expect(signals.habits[1]?.done).toEqual([signals.days[1]?.date, signals.days[3]?.date]);
  });
});
