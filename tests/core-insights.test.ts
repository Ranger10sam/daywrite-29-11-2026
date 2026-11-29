import { describe, expect, it } from "vitest";
import { createJourney, emptyData, mockPlan, uuid } from "../src/core/engine";
import { journeyInsights, recommendationKey } from "../src/core/insights";
import { defaultSchedule } from "../src/core/schedule";
import type { DaywriteData, Journey } from "../src/core/types";

function fixture() {
  const data = emptyData();
  const journey = createJourney(
    {
      title: "Learn 40 lessons",
      description: "",
      category: "learning",
      startDate: "2026-11-01",
      targetDate: "2026-12-31",
      currentValue: 0,
      targetValue: 40,
      unit: "lessons",
      measurement: "modules",
      difficulty: "balanced",
      sessionMinutes: 20,
      schedule: { ...defaultSchedule("UTC"), kind: "daily", restDays: [] },
    },
    data.ownerId,
  );
  data.journeys = [journey];
  return { data, journey };
}
function manual(
  data: DaywriteData,
  journey: Journey,
  date: string,
  value: number,
) {
  data.progressEntries.push({
    id: uuid(),
    journeyId: journey.id,
    date,
    value,
    minutes: 10,
    reason: "Progress",
    createdAt: `${date}T12:00:00Z`,
  });
  journey.currentValue += value;
}
describe("per-journey deterministic deeper insights", () => {
  it("withholds forecasts for fewer than three independent work dates", () => {
    const { data, journey } = fixture();
    for (let i = 0; i < 3; i++) manual(data, journey, "2026-11-29", 1);
    expect(
      journeyInsights(data, journey, "2026-11-29").estimatedCompletion,
    ).toBeNull();
    expect(journeyInsights(data, journey, "2026-11-29").workDays).toBe(1);
  });
  it("uses calendar-day pace after three observed dates and labels forecasts conservatively", () => {
    const { data, journey } = fixture();
    for (const date of ["2026-11-27", "2026-11-28", "2026-11-29"])
      manual(data, journey, date, 1);
    const insight = journeyInsights(data, journey, "2026-11-29");
    expect(insight.actualRate).toBe(1);
    expect(insight.estimatedCompletion).toBe("2027-01-05");
  });
  it("never adds another goal’s custom units to a comparison", () => {
    const { data, journey } = fixture();
    manual(data, journey, "2026-11-29", 2);
    data.progressEntries.push({
      id: uuid(),
      journeyId: uuid(),
      date: "2026-11-29",
      value: 10000,
      minutes: 1,
      reason: "Different unit",
      createdAt: "2026-11-29T12:00:00Z",
    });
    expect(journeyInsights(data, journey, "2026-11-29").thisWeek).toBe(2);
    expect(
      journeyInsights(data, journey, "2026-11-29").weekChangePercent,
    ).toBeNull();
  });
  it("derives strongest days, missed time slots and actual/planned duration from recorded occurrences", () => {
    const { data, journey } = fixture();
    const template = mockPlan(journey, "2026-11-16").missions[0]!;
    data.missions = [
      "2026-11-16",
      "2026-11-23",
      "2026-11-17",
      "2026-11-24",
    ].map((date, i) => ({
      ...template,
      id: uuid(),
      date,
      originalDate: date,
      status: i < 2 ? "completed" : "skipped",
      actualMinutes: i < 2 ? 20 + i * 10 : 0,
      actualValue: i < 2 ? 1 : 0,
    }));
    const insight = journeyInsights(data, journey, "2026-11-29");
    expect(insight.strongestDay?.day).toBe(1);
    expect(insight.missedSlots[0]?.missed).toBe(2);
    expect(insight.medianMinutes).toBe(25);
    expect(insight.averagePlannedMinutes).toBe(20);
  });
  it("ignores duplicate mission-ledger audit when comparing weeks", () => {
    const { data, journey } = fixture();
    const mission = {
      ...mockPlan(journey, "2026-11-29").missions[0]!,
      actualValue: 2,
    };
    data.missions = [mission];
    for (let i = 0; i < 2; i++)
      data.progressEntries.push({
        id: uuid(),
        journeyId: journey.id,
        missionId: mission.id,
        value: 2,
        minutes: 20,
        date: "2026-11-29",
        createdAt: "2026-11-29T12:00:00Z",
        reason: "Two device audit",
      });
    expect(journeyInsights(data, journey, "2026-11-29").thisWeek).toBe(2);
  });
  it("stably dismisses a recommendation until relevant session evidence changes", () => {
    const { journey } = fixture();
    const missions = mockPlan(journey, "2026-11-29").missions;
    const key = recommendationKey(journey, "recovery", missions, "2026-11-29");
    expect(recommendationKey(journey, "recovery", missions, "2026-11-29")).toBe(
      key,
    );
    missions[0]!.status = "skipped";
    expect(
      recommendationKey(journey, "recovery", missions, "2026-11-29"),
    ).not.toBe(key);
  });
});
