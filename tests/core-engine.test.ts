import { describe, expect, it } from "vitest";
import {
  adaptations,
  analytics,
  canCreateJourney,
  canEditJourney,
  createJourney,
  emptyData,
  hasPro,
  milestoneProgress,
  mockPlan,
  progress,
  recalculateJourney,
  refreshMissions,
  rescueOptions,
  uuid,
} from "../src/core/engine";
import {
  addDays,
  defaultSchedule,
  detectConflicts,
  isDate,
  isMissed,
  isRestDay,
  isScheduled,
  localDate,
  scheduledDates,
  stableOccurrenceId,
} from "../src/core/schedule";
import {
  BackupSchema,
  JourneyInputSchema,
  PlanSchema,
} from "../src/core/schema";
import { exportBackup, mergeBackup, previewImport } from "../src/core/backup";
import type { JourneyInput, ProgressEntry } from "../src/core/types";
import { wallClockInstant } from "../src/core/time";
import { mapGatewayPlan, planWithFallback } from "../src/core/planning";

const owner = "00000000-0000-4000-a000-000000000001";
function goal(overrides: Partial<JourneyInput> = {}) {
  return createJourney(
    {
      title: "Read twelve books",
      description: "A little reading every day",
      category: "reading",
      currentValue: 0,
      targetValue: 12,
      unit: "books",
      measurement: "quantity",
      difficulty: "balanced",
      sessionMinutes: 20,
      startDate: "2026-11-01",
      targetDate: "2027-01-31",
      schedule: {
        ...defaultSchedule("Asia/Kolkata"),
        kind: "daily",
        restDays: [],
      },
      ...overrides,
    },
    owner,
    "2026-11-01T00:00:00.000Z",
  );
}
function entry(journeyId: string, value: number, id = uuid()): ProgressEntry {
  return {
    id,
    journeyId,
    value,
    date: "2026-11-29",
    createdAt: "2026-11-29T00:00:00.000Z",
    minutes: 20,
    reason: "Test progress",
  };
}

describe("deterministic progress", () => {
  it("uses actual custom units and caps display percentages", () => {
    expect(progress(goal({ currentValue: 3, targetValue: 12 }))).toBe(25);
    expect(progress({ currentValue: 15, targetValue: 12 })).toBe(100);
    expect(progress({ currentValue: -1, targetValue: 12 })).toBe(0);
    expect(progress({ currentValue: 1, targetValue: 0 })).toBe(0);
  });
  it("deduplicates event identities and preserves partial values", () => {
    const j = goal();
    const e = entry(j.id, 0.3);
    expect(recalculateJourney(j, [e, e, entry(j.id, 0.2)]).currentValue).toBe(
      0.5,
    );
  });
  it("cannot count one mission twice when two devices submit independent completion ledgers", () => {
    const j = goal();
    const m = {
      ...mockPlan(j, "2026-11-29").missions[0]!,
      actualValue: 2,
      status: "completed" as const,
    };
    const a = { ...entry(j.id, 2), missionId: m.id };
    const b = { ...entry(j.id, 2), missionId: m.id };
    expect(recalculateJourney(j, [a, b], [m, m]).currentValue).toBe(2);
  });
  it("supports compensating entries without deleting history", () => {
    const j = goal();
    expect(
      recalculateJourney(j, [entry(j.id, 2), entry(j.id, -1)]).currentValue,
    ).toBe(1);
  });
  it("computes explicitly weighted milestone progress", () => {
    const j = goal();
    j.milestones = [
      {
        id: uuid(),
        title: "First",
        targetValue: 3,
        weight: 1,
        completed: true,
      },
      {
        id: uuid(),
        title: "Finish",
        targetValue: 12,
        weight: 3,
        completed: false,
      },
    ];
    expect(milestoneProgress(j)).toBe(25);
  });
  it("counts initial progress exactly once and updates completion", () => {
    const j = goal({ currentValue: 2 });
    expect(recalculateJourney(j, [entry(j.id, 10)]).status).toBe("completed");
    expect(recalculateJourney(j, [entry(j.id, 1)]).currentValue).toBe(3);
  });
  it("separates schedule adherence from measured goal progress", () => {
    const data = emptyData();
    const j = goal({ currentValue: 6 });
    const plan = mockPlan(j, "2026-11-29");
    data.journeys = [j];
    data.missions = plan.missions;
    const result = analytics(data, "2026-11-29");
    expect(result.averageProgress).toBe(50);
    expect(result.adherence).toBe(0);
  });
});

describe("date-only recurrence and calendar", () => {
  it("compares schedule conflicts as actual instants across timezones and calendar dates", () => {
    const a = goal({
      schedule: {
        ...defaultSchedule("Asia/Kolkata"),
        kind: "dates",
        dates: ["2026-11-29"],
        restDays: [],
        time: "09:00",
      },
    });
    const b = goal({
      schedule: {
        ...defaultSchedule("Europe/London"),
        kind: "dates",
        dates: ["2026-11-29"],
        restDays: [],
        time: "03:30",
      },
    });
    expect(detectConflicts([a, b], "2026-11-29", "Asia/Kolkata")).toHaveLength(
      1,
    );
    b.schedule.time = "09:00";
    expect(detectConflicts([a, b], "2026-11-29", "Asia/Kolkata")).toHaveLength(
      0,
    );
    a.schedule.time = "00:15";
    b.schedule = {
      ...b.schedule,
      timezone: "America/New_York",
      dates: ["2026-11-28"],
      time: "13:45",
    };
    expect(detectConflicts([a, b], "2026-11-29", "Asia/Kolkata")).toHaveLength(
      1,
    );
  });
  it("includes the two-date boundary between extreme IANA offsets", () => {
    const a = goal({
      schedule: {
        ...defaultSchedule("Pacific/Kiritimati"),
        kind: "dates",
        dates: ["2026-11-29"],
        restDays: [],
        time: "00:15",
      },
    });
    const b = goal({
      schedule: {
        ...defaultSchedule("Etc/GMT+12"),
        kind: "dates",
        dates: ["2026-11-27"],
        restDays: [],
        time: "22:15",
      },
    });
    expect(
      detectConflicts([a, b], "2026-11-29", "Pacific/Kiritimati"),
    ).toHaveLength(1);
  });
  it("skips nonexistent DST wall times and rejects invalid civil dates and zones", () => {
    expect(
      wallClockInstant("2026-03-08", "02:30", "America/New_York"),
    ).toBeNull();
    expect(wallClockInstant("2026-02-30", "09:00", "UTC")).toBeNull();
    expect(wallClockInstant("2026-11-29", "09:00", "Invalid/Zone")).toBeNull();
  });
  it("honors available weekdays in weekly-frequency rules", () => {
    const j = goal({
      schedule: {
        ...defaultSchedule("UTC"),
        kind: "weeklyFrequency",
        weeklyFrequency: 2,
        weekdays: [2, 4],
        restDays: [],
      },
    });
    expect(scheduledDates(j, "2026-11-30", 2)).toEqual([
      "2026-12-01",
      "2026-12-03",
    ]);
  });
  it("rejects impossible dates and accepts leap years", () => {
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("2028-02-29")).toBe(true);
    expect(isDate("2026-2-01")).toBe(false);
  });
  it("handles DST transitions without changing recurrence dates", () => {
    const j = goal({
      startDate: "2026-03-06",
      targetDate: "2026-03-12",
      schedule: {
        ...defaultSchedule("America/New_York"),
        kind: "daily",
        restDays: [],
      },
    });
    expect(scheduledDates(j, j.startDate)).toEqual([
      "2026-03-06",
      "2026-03-07",
      "2026-03-08",
      "2026-03-09",
      "2026-03-10",
      "2026-03-11",
      "2026-03-12",
    ]);
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
  });
  it("uses requested timezone at midnight boundaries", () => {
    const instant = new Date("2026-11-29T00:30:00Z");
    expect(localDate(instant, "Asia/Kolkata")).toBe("2026-11-29");
    expect(localDate(instant, "America/Los_Angeles")).toBe("2026-11-28");
  });
  it("treats rest days and planned breaks as unscheduled", () => {
    const schedule = {
      ...defaultSchedule(),
      kind: "daily" as const,
      restDays: [0]!,
      breaks: [{ start: "2026-11-30", end: "2026-12-03" }],
    };
    expect(isRestDay("2026-11-29", schedule)).toBe(true);
    expect(
      isScheduled("2026-12-01", "2026-11-01", "2027-01-01", schedule),
    ).toBe(false);
    expect(
      isScheduled("2026-12-04", "2026-11-01", "2027-01-01", schedule),
    ).toBe(true);
  });
  it("supports weekdays, every N days, selected dates and weekly frequency", () => {
    const base = defaultSchedule();
    expect(isScheduled("2026-11-30", "2026-11-01", "2027-01-01", base)).toBe(
      true,
    );
    expect(
      isScheduled("2026-11-30", "2026-11-29", "2027-01-01", {
        ...base,
        kind: "everyN",
        restDays: [],
        everyN: 2,
      }),
    ).toBe(false);
    expect(
      isScheduled("2026-12-01", "2026-11-29", "2027-01-01", {
        ...base,
        kind: "everyN",
        restDays: [],
        everyN: 2,
      }),
    ).toBe(true);
    expect(
      isScheduled("2026-12-03", "2026-11-01", "2027-01-01", {
        ...base,
        kind: "dates",
        dates: ["2026-12-03"],
      }),
    ).toBe(true);
    const j = goal({
      startDate: "2026-11-30",
      targetDate: "2026-12-06",
      schedule: { ...base, kind: "weeklyFrequency", weeklyFrequency: 3 },
    });
    expect(scheduledDates(j, j.startDate)).toHaveLength(3);
  });
  it("never generates sessions while paused or after deadline", () => {
    const j = goal();
    j.status = "paused";
    expect(scheduledDates(j, "2026-11-29")).toEqual([]);
    j.status = "active";
    expect(scheduledDates(j, "2027-02-01")).toEqual([]);
  });
  it("creates stable UUID occurrence IDs across timezone and repeated generation", () => {
    const j = goal();
    const data = emptyData();
    data.journeys = [j];
    const initial = refreshMissions(data, "2026-11-29");
    const repeated = refreshMissions(initial, "2026-11-29");
    expect(repeated.missions).toHaveLength(7);
    expect(stableOccurrenceId(j.id, "2026-11-29")).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-5[\da-f]{3}-a[\da-f]{3}-[\da-f]{12}$/,
    );
  });
  it("does not increase workloads just because a session was missed", () => {
    const j = goal();
    expect(mockPlan(j, "2026-11-29").missions[0]!.quantity).toBe(
      mockPlan(j, "2026-12-29").missions[0]!.quantity,
    );
  });
  it("does not create a duplicate occurrence beside a manually rescheduled session", () => {
    const j = goal();
    const data = emptyData();
    data.journeys = [j];
    const m = mockPlan(j, "2026-11-29").missions[0]!;
    data.missions = [{ ...m, id: uuid(), originalDate: "2026-11-28" }];
    const refreshed = refreshMissions(data, "2026-11-29");
    expect(
      refreshed.missions.filter((x) => x.date === "2026-11-29"),
    ).toHaveLength(1);
  });
  it("detects missed sessions without treating moved/partial work as missed", () => {
    const m = mockPlan(goal(), "2026-11-28").missions[0]!;
    expect(isMissed(m, "2026-11-29")).toBe(true);
    expect(isMissed({ ...m, status: "rescheduled" }, "2026-11-29")).toBe(false);
    expect(isMissed({ ...m, status: "partial" }, "2026-11-29")).toBe(false);
  });
  it("detects overlapping schedules", () => {
    const a = goal();
    const b = goal();
    expect(detectConflicts([a, b], "2026-11-29")).toHaveLength(1);
    b.schedule.time = "20:00";
    expect(detectConflicts([a, b], "2026-11-29")).toHaveLength(0);
  });
});

describe("planning and adaptation", () => {
  it("validates mock plans for every supported category", () => {
    for (const category of [
      "fitness",
      "learning",
      "reading",
      "creativity",
      "career",
      "personal",
      "custom",
    ] as const) {
      const plan = mockPlan(goal({ category }), "2026-11-29");
      expect(PlanSchema.safeParse(plan).success).toBe(true);
      expect(plan.missions).toHaveLength(7);
      expect(plan.source).toBe("rules");
      expect(plan.milestones.at(-1)?.targetValue).toBe(12);
    }
  });
  it("rejects malformed plans and nonfinite metrics", () => {
    expect(
      PlanSchema.safeParse({
        source: "remote",
        summary: "Hi",
        missions: "garbage",
      }).success,
    ).toBe(false);
    const j = goal();
    expect(
      JourneyInputSchema.safeParse({ ...j, targetValue: NaN }).success,
    ).toBe(false);
    expect(
      JourneyInputSchema.safeParse({ ...j, targetDate: "2026-01-01" }).success,
    ).toBe(false);
  });
  it("keeps tiny custom units usable", () => {
    expect(
      PlanSchema.safeParse(
        mockPlan(goal({ targetValue: 0.0001 }), "2026-11-29"),
      ).success,
    ).toBe(true);
  });
  it("offers recovery after missed scheduled sessions", () => {
    const j = goal();
    const missions = mockPlan(j, "2026-11-20").missions;
    expect(adaptations(j, missions, "2026-11-29")[0]?.kind).toBe("recovery");
  });
  it("suggests short sessions when evidence supports them", () => {
    const j = goal();
    const missions = mockPlan(j, "2026-11-24")
      .missions.slice(0, 4)
      .map((m, i) => ({
        ...m,
        minutes: i < 2 ? 60 : 20,
        status: i < 2 ? ("skipped" as const) : ("completed" as const),
      }));
    expect(adaptations(j, missions, "2026-11-29")[0]?.suggestedMinutes).toBe(
      20,
    );
  });
  it("does not increase fitness intensity in recovery", () => {
    const j = goal({ category: "fitness" });
    const options = rescueOptions(j, "2026-11-29");
    expect(
      options.find((o) => o.kind === "gradual")?.patch.sessionMinutes,
    ).toBe(j.sessionMinutes);
    expect(
      options.find((o) => o.kind === "extend")?.patch.targetDate! >
        j.targetDate,
    ).toBe(true);
    expect(options.find((o) => o.kind === "pause")?.patch.status).toBe(
      "paused",
    );
    expect(j.status).toBe("active");
  });
  it("rejects unsupported date spans instead of silently truncating the plan", () => {
    expect(() => goal({ targetDate: "9999-12-31" })).toThrow("within 10 years");
  });
  it("changes assigned quantities when a lighter recovery is accepted and rejects unsafe catch-up pressure", () => {
    const j = goal({ measurement: "distance", unit: "km" });
    const baseline = mockPlan(j, "2026-11-29").missions[0]!.quantity;
    const lighter = rescueOptions(j, "2026-11-29").find(
      (o) => o.kind === "lighter",
    )!;
    expect(
      mockPlan({ ...j, ...lighter.patch }, "2026-11-29").missions[0]!.quantity,
    ).toBeCloseTo(baseline * 0.75);
    expect(
      rescueOptions(j, "2027-01-30").find((o) => o.kind === "gradual")
        ?.feasible,
    ).toBe(false);
    j.currentValue = 3.3;
    const gradual = rescueOptions(j, "2026-11-29").find(
      (o) => o.kind === "gradual",
    )!;
    expect(gradual.feasible).toBe(true);
    expect(gradual.patch.sessionQuantity).toBeGreaterThan(baseline);
    expect(gradual.patch.sessionQuantity!).toBeLessThanOrEqual(baseline * 1.1);
    expect(
      rescueOptions({ ...j, category: "fitness" }, "2026-11-29").find(
        (o) => o.kind === "gradual",
      )?.feasible,
    ).toBe(false);
  });
  it("plans two coding problems over 78 available days without splitting a problem", () => {
    const j = goal({
      title: "Complete 2 DSA questions",
      startDate: "2026-11-29",
      targetDate: "2027-02-14",
      targetValue: 2,
      unit: "problems",
    });
    const plan = mockPlan(j, "2026-11-29");
    expect(plan.milestones.map((m) => m.targetValue)).toEqual([1, 2]);
    expect(plan.missions.map((m) => m.quantity)).toEqual(Array(7).fill(1));
    const lighter = rescueOptions(j, "2026-11-29").find((o) => o.kind === "lighter")!;
    expect(lighter.before).toContain("78 available sessions");
    expect(lighter.after).toContain("work per session (problems): up to 1.");
    expect(lighter.patch).toMatchObject({ sessionQuantity: 1, sessionMinutes: 15 });
    expect(lighter.after).toContain("Your remaining work fits this schedule.");
  });
  it("does not claim a deadline extension can invent dates in a fixed-date schedule", () => {
    const j = goal({
      schedule: {
        ...defaultSchedule("UTC"),
        kind: "dates",
        dates: ["2026-11-01"],
        restDays: [],
      },
    });
    expect(
      rescueOptions(j, "2026-11-29").find((o) => o.kind === "extend")?.feasible,
    ).toBe(false);
  });
  it("falls back without losing the existing goal when the AI service fails", async () => {
    const j = goal();
    const response = await planWithFallback(j, async () => {
      throw new Error("Timeout");
    });
    expect(response.fallback).toBe(true);
    expect(response.plan.source).toBe("rules");
    expect(j.targetValue).toBe(12);
  });
  it("rejects remote plans that change the goal or duplicate a session", () => {
    const j = goal();
    const valid = {
      source: "remote",
      summary: "A plan",
      milestones: [{ title: "Finish", targetValue: 12 }],
      missions: [
        {
          title: "Read",
          scheduledDate: "2026-11-29",
          expectedMinutes: 20,
          targetQuantity: 1,
          unit: "books",
        },
      ],
      recommendations: [],
    };
    expect(mapGatewayPlan(valid, j).source).toBe("remote");
    expect(() =>
      mapGatewayPlan(
        { ...valid, missions: [...valid.missions, ...valid.missions] },
        j,
      ),
    ).toThrow("invalid schedule");
    expect(() =>
      mapGatewayPlan(
        { ...valid, milestones: [{ title: "Changed", targetValue: 15 }] },
        j,
      ),
    ).toThrow("changed your goal");
  });
});

describe("entitlement and portable data boundaries", () => {
  it("limits only active free journeys", () => {
    const journeys = Array.from({ length: 4 }, () => goal());
    expect(canCreateJourney(journeys)).toBe(false);
    journeys[0]!.status = "archived";
    expect(canCreateJourney(journeys)).toBe(true);
  });
  it("does not accept mock or expired paid access", () => {
    expect(
      hasPro({
        pro: true,
        source: "none",
        expiresAt: null,
        verifiedAt: new Date().toISOString(),
      }),
    ).toBe(false);
    expect(
      hasPro({
        pro: true,
        source: "server",
        expiresAt: "2020-01-01T00:00:00Z",
        verifiedAt: "2019-01-01T00:00:00Z",
      }),
    ).toBe(false);
  });
  it("preserves all journeys after downgrade and requires chosen editing slots", () => {
    const data = emptyData();
    data.journeys = Array.from({ length: 5 }, () => goal());
    expect(
      canEditJourney(data.journeys[0]!, data.journeys, data.preferences),
    ).toBe(false);
    data.preferences.freeEditableJourneyIds = [data.journeys[0]!.id];
    expect(
      canEditJourney(data.journeys[0]!, data.journeys, data.preferences),
    ).toBe(true);
  });
  it("round trips versioned backups without secrets or paid entitlements", () => {
    const data = emptyData();
    data.ownerId = owner;
    data.journeys = [goal()];
    const json = exportBackup(data);
    expect(previewImport(json).journeys).toBe(1);
    expect(JSON.parse(json)).not.toHaveProperty("outbox");
    expect(JSON.parse(json)).not.toHaveProperty("entitlement");
    expect(BackupSchema.safeParse(JSON.parse(json)).success).toBe(true);
  });
  it("deduplicates import, remaps owners, recalculates progress and preserves consent", () => {
    const existing = emptyData();
    const backup = emptyData();
    backup.ownerId = owner;
    const j = goal();
    backup.journeys = [j];
    backup.progressEntries = [entry(j.id, 3)];
    backup.preferences.analyticsConsent = true;
    let merged = mergeBackup(existing, exportBackup(backup));
    merged = mergeBackup(merged, exportBackup(backup));
    expect(merged.journeys).toHaveLength(1);
    expect(merged.progressEntries).toHaveLength(1);
    expect(merged.journeys[0]!.ownerId).toBe(existing.ownerId);
    expect(merged.journeys[0]!.currentValue).toBe(3);
    expect(merged.preferences.analyticsConsent).toBe(false);
  });
  it("rejects corrupted, unsupported and orphaned backups", () => {
    expect(() => previewImport("{")).toThrow("valid JSON");
    expect(() => previewImport('{"schemaVersion":999}')).toThrow("unsupported");
    const data = emptyData();
    data.progressEntries = [entry(uuid(), 1)];
    expect(() => previewImport(exportBackup(data))).toThrow(
      "without a journey",
    );
  });
});
