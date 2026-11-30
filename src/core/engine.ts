import type {
  Adaptation,
  DaywriteData,
  Entitlement,
  Journey,
  JourneyInput,
  Mission,
  Preferences,
  ProgressEntry,
  RescueOption,
} from "./types";
import {
  addDays,
  isMissed,
  isScheduled,
  localDate,
  scheduledCount,
  scheduledDates,
  stableOccurrenceId,
} from "./schedule";
import { JourneyInputSchema, PlanSchema, type Plan } from "./schema";
import {
  formatNumber,
  measurableMilestones,
  usesWholeUnits,
} from "./measurement";
import { emptyCompanion } from "./companion-schema";

export function uuid(): string {
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.randomUUID)
    return globalThis.crypto.randomUUID();
  // Device storage identifiers are not authentication credentials.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const v = Math.floor(Math.random() * 16);
    return (c === "x" ? v : (v & 3) | 8).toString(16);
  });
}
export function defaultPreferences(): Preferences {
  return {
    onboarded: false,
    displayName: "",
    theme: "mint",
    reducedMotion: false,
    analyticsConsent: false,
    personalization: true,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    weekStartsOn: 1,
    planningTime: "08:00",
    reminderTime: "18:00",
    coachingStyle: "gentle",
    notifications: false,
    reminderCategories: {
      mission: true,
      incomplete: true,
      milestone: true,
      reflection: true,
      rescue: true,
      celebration: true,
    },
    quietHours: { start: "21:00", end: "08:00" },
    freeEditableJourneyIds: [],
    widgetJourneyId: null,
    dismissedRecommendationKeys: [],
  };
}
export function emptyData(): DaywriteData {
  return {
    schemaVersion: 2,
    companion: emptyCompanion(),
    ownerId: uuid(),
    journeys: [],
    missions: [],
    progressEntries: [],
    notes: [],
    revisions: [],
    preferences: defaultPreferences(),
    outbox: [],
    updatedAt: new Date().toISOString(),
  };
}
export function progress(
  journey: Pick<Journey, "currentValue" | "targetValue">,
): number {
  return !Number.isFinite(journey.targetValue) || journey.targetValue <= 0
    ? 0
    : Math.min(
        100,
        Math.max(0, (journey.currentValue / journey.targetValue) * 100),
      );
}
export function milestoneProgress(journey: Journey): number {
  const milestones = measurableMilestones(journey);
  const total = milestones.reduce((s, m) => s + m.weight, 0);
  return total
    ? (milestones.filter((m) => m.completed).reduce((s, m) => s + m.weight, 0) /
        total) *
        100
    : 0;
}
export function hasPro(entitlement?: Entitlement, now = new Date()): boolean {
  return (
    !!entitlement &&
    entitlement.pro &&
    entitlement.source === "server" &&
    !!entitlement.verifiedAt &&
    !!entitlement.expiresAt &&
    new Date(entitlement.verifiedAt) <= now &&
    new Date(entitlement.expiresAt) > now
  );
}
export function canCreateJourney(
  journeys: Journey[],
  entitlement?: Entitlement,
): boolean {
  return (
    hasPro(entitlement) ||
    journeys.filter((j) => j.status === "active").length < 4
  );
}
export function canEditJourney(
  journey: Journey,
  journeys: Journey[],
  preferences: Preferences,
  entitlement?: Entitlement,
): boolean {
  return (
    hasPro(entitlement) ||
    journey.status !== "active" ||
    journeys.filter((j) => j.status === "active").length <= 4 ||
    preferences.freeEditableJourneyIds.includes(journey.id)
  );
}
export function createJourney(
  input: JourneyInput,
  ownerId: string,
  now = new Date().toISOString(),
): Journey {
  const valid = JourneyInputSchema.parse(input);
  return {
    ...valid,
    id: uuid(),
    ownerId,
    status: valid.currentValue >= valid.targetValue ? "completed" : "active",
    initialValue: valid.currentValue,
    milestones: [],
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
}
const verbs: Record<Journey["category"], string> = {
  fitness: "Move toward",
  learning: "Learn a little more",
  reading: "Read your next pages",
  creativity: "Make something meaningful",
  career: "Build your next skill",
  personal: "Take one small step",
  custom: "Make a little progress",
};
export function mockPlan(
  journey: Journey,
  from = localDate(new Date(), journey.schedule.timezone),
): Plan {
  const dates = scheduledDates(journey, from, 7);
  // Missing a session never silently increases later workload. Schedule edits are user approved.
  const quantity = plannedSessionQuantity(journey);
  const remaining = journey.targetValue - journey.initialValue;
  const targets = [
    ...new Set(
      [0.25, 0.5, 0.75, 1].map((p) =>
        p === 1
          ? journey.targetValue
          : journey.initialValue +
            (usesWholeUnits(journey)
              ? Math.ceil(remaining * p)
              : remaining * p),
      ),
    ),
  ].filter(
    (target) =>
      target > 0 &&
      (target > journey.initialValue || target === journey.targetValue),
  );
  const milestones = targets.map((target, i) => ({
    id: stableOccurrenceId(journey.id, `milestone-${i}`),
    title:
      target === journey.targetValue
        ? "Reach your goal"
        : `Reach ${formatNumber(target)} ${journey.unit}`,
    targetValue: target,
    weight: 1,
    completed: journey.currentValue >= target,
  }));
  const missions: Mission[] = dates.map((date) => ({
    id: stableOccurrenceId(journey.id, date),
    journeyId: journey.id,
    title: verbs[journey.category],
    description: `${journey.title}: a ${journey.sessionMinutes}-minute session at your pace.`,
    date,
    originalDate: date,
    minutes: journey.sessionMinutes,
    quantity,
    unit: journey.unit,
    status: "scheduled",
    actualValue: 0,
    actualMinutes: 0,
    reflection: "",
    source: "rules",
    scheduledTime: journey.schedule.time,
    timezone: journey.schedule.timezone,
    updatedAt: journey.updatedAt,
    version: 1,
  }));
  return PlanSchema.parse({
    source: "rules",
    summary: `A practical, rule-based plan for ${journey.title}. Start with ${journey.sessionMinutes}-minute sessions and review your pace as you go.`,
    milestones,
    missions,
    estimatedCompletion: journey.targetDate,
  });
}
export function plannedSessionQuantity(journey: Journey): number {
  return Math.min(
    Math.max(0, journey.targetValue - journey.currentValue),
    sessionCapacity(journey),
  );
}

export function sessionCapacity(journey: Journey): number {
  const baseline =
    journey.sessionQuantity ??
    Math.max(0, journey.targetValue - journey.initialValue) /
      Math.max(1, scheduledCount(journey));
  return usesWholeUnits(journey) ? Math.ceil(baseline) : baseline;
}
export function refreshMissions(
  data: DaywriteData,
  today = localDate(new Date(), data.preferences.timezone),
): DaywriteData {
  const existing = new Set(data.missions.map((m) => m.id));
  const missions = data.missions.map((m) => ({ ...m }));
  for (const journey of data.journeys.filter((j) => j.status === "active")) {
    for (const prior of missions.filter(
      (m) =>
        m.journeyId === journey.id &&
        m.status === "rescheduled" &&
        m.date >= today &&
        (m.retiredBySchedule ||
          m.reflection ===
            "Schedule revised; previous session retained for history."),
    )) {
      if (
        prior.moveHistory?.length ||
        isScheduled(
          prior.date,
          journey.startDate,
          journey.targetDate,
          journey.schedule,
        )
      ) {
        prior.status =
          prior.actualValue > 0 || prior.actualMinutes > 0
            ? "partial"
            : "scheduled";
        prior.retiredBySchedule = false;
        prior.minutes = journey.sessionMinutes;
        prior.quantity = plannedSessionQuantity(journey);
        prior.scheduledTime = journey.schedule.time;
        prior.timezone = journey.schedule.timezone;
        prior.version++;
        prior.updatedAt = new Date().toISOString();
      }
    }
    for (const mission of mockPlan(journey, today).missions) {
      if (!existing.has(mission.id)) {
        // A manually moved session may already occupy this date with a different stable id.
        if (
          missions.some(
            (m) =>
              m.journeyId === journey.id &&
              m.date === mission.date &&
              m.status !== "rescheduled",
          )
        )
          continue;
        if (
          missions.some(
            (m) =>
              m.journeyId === journey.id &&
              m.date !== mission.date &&
              m.moveHistory?.some((move) => move.from === mission.date),
          )
        )
          continue;
        missions.push(mission);
        existing.add(mission.id);
      } else {
        // A moved occurrence keeps its stable identity and its chosen exception date.
      }
    }
  }
  return { ...data, missions };
}
export function recalculateJourney(
  journey: Journey,
  entries: ProgressEntry[],
  missions?: Mission[],
): Journey {
  const ids = new Set<string>();
  // Session totals are authoritative. Their delta ledger is audit history, not another amount to add.
  // Two devices completing the same occurrence therefore cannot multiply completed work.
  const value = entries
    .filter(
      (e) =>
        e.journeyId === journey.id &&
        (!missions || !e.missionId) &&
        !ids.has(e.id) &&
        !!ids.add(e.id),
    )
    .reduce((sum, e) => sum + e.value, journey.initialValue);
  const occurrences = new Map(
    (missions ?? [])
      .filter((m) => m.journeyId === journey.id)
      .map((m) => [m.id, m]),
  );
  const sessionValue = [...occurrences.values()].reduce(
    (sum, m) => sum + m.actualValue,
    0,
  );
  const currentValue = Math.max(
    0,
    Math.round((value + sessionValue) * 1e9) / 1e9,
  );
  return {
    ...journey,
    currentValue,
    milestones: journey.milestones.map((m) => ({
      ...m,
      completed: currentValue >= m.targetValue,
    })),
    status:
      currentValue >= journey.targetValue
        ? "completed"
        : journey.status === "completed"
          ? "active"
          : journey.status,
  };
}
export function analytics(
  data: DaywriteData,
  today = localDate(new Date(), data.preferences.timezone),
) {
  const uniqueMissions = [
    ...new Map(data.missions.map((m) => [m.id, m])).values(),
  ];
  const manualEntries = data.progressEntries.filter((e) => !e.missionId);
  const due = data.missions.filter(
    (m) => m.date <= today && m.status !== "rescheduled",
  );
  const completed = due.filter((m) => m.status === "completed");
  const weeks = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const planned = data.missions.filter(
      (m) => m.date === date && m.status !== "rescheduled",
    ).length;
    const done = data.missions.filter(
      (m) => m.date === date && m.status === "completed",
    ).length;
    return {
      date,
      planned,
      completed: done,
      minutes:
        manualEntries
          .filter((e) => e.date === date)
          .reduce((s, e) => s + e.minutes, 0) +
        uniqueMissions
          .filter((m) => m.date === date)
          .reduce((s, m) => s + m.actualMinutes, 0),
    };
  });
  return {
    completed: completed.length,
    scheduled: due.length,
    adherence: due.length ? (completed.length / due.length) * 100 : 0,
    averageProgress: data.journeys.length
      ? data.journeys.reduce((s, j) => s + progress(j), 0) /
        data.journeys.length
      : 0,
    milestones: data.journeys.reduce(
      (s, j) => s + measurableMilestones(j).filter((m) => m.completed).length,
      0,
    ),
    minutes:
      manualEntries.reduce((s, e) => s + e.minutes, 0) +
      uniqueMissions.reduce((s, m) => s + m.actualMinutes, 0),
    week: weeks,
  };
}
export function adaptations(
  journey: Journey,
  missions: Mission[],
  today = localDate(),
): Adaptation[] {
  const recent = missions.filter(
    (m) =>
      m.journeyId === journey.id &&
      m.date >= addDays(today, -14) &&
      m.date <= today,
  );
  const missed = recent.filter(
    (m) => isMissed(m, today) || m.status === "skipped",
  );
  if (missed.length >= 3)
    return [
      {
        kind: "recovery",
        title: "Make room for a gentler restart",
        explanation: `${missed.length} recent sessions did not fit your week. Your completed progress is safe. Try a smaller next step.`,
      },
    ];
  const long = recent.filter((m) => m.minutes >= 45);
  const shortCompleted = recent.filter(
    (m) => m.minutes <= 30 && m.status === "completed",
  );
  if (
    long.filter((m) => isMissed(m, today) || m.status === "skipped").length >=
      2 &&
    shortCompleted.length >= 2
  )
    return [
      {
        kind: "shorter",
        title: "Smaller sessions seem to fit",
        explanation:
          "You completed at least two shorter sessions and missed two longer ones. Consider shorter sessions.",
        suggestedMinutes: 20,
      },
    ];
  if (
    missions
      .filter((m) => m.journeyId === journey.id)
      .reduce(
        (count, mission) =>
          count +
          (mission.moveHistory ?? []).filter((move) => {
            const date = localDate(
              new Date(move.createdAt),
              journey.schedule.timezone,
            );
            return date >= addDays(today, -14) && date <= today;
          }).length,
        0,
      ) >= 3
  )
    return [
      {
        kind: "reschedule",
        title: "Try a different time",
        explanation:
          "You moved at least three recent sessions. Review when your available time actually falls.",
      },
    ];
  if (recent.filter((m) => m.status === "completed").length >= 3)
    return [
      {
        kind: "maintain",
        title: "Your current pace is working",
        explanation:
          "You completed at least three recent sessions. Keep this rhythm if it feels sustainable.",
      },
    ];
  return [];
}

function recoverySessionDates(
  journey: Journey,
  today: string,
  missions: Mission[],
  until = journey.targetDate,
): string[] {
  const records = missions.filter((m) => m.journeyId === journey.id);
  const movedAway = new Set(
    records.flatMap((m) =>
      (m.moveHistory ?? [])
        .filter((move) => move.from !== m.date)
        .map((move) => move.from),
    ),
  );
  const closed = new Set(
    records
      .filter((m) => m.status === "completed" || m.status === "skipped")
      .map((m) => m.date),
  );
  const dates = new Set(
    scheduledDates(
      { ...journey, targetDate: until, status: "active" },
      today,
      3660,
    ),
  );
  for (const mission of records.filter(
    (m) =>
      m.moveHistory?.length &&
      m.date >= today &&
      m.date <= until &&
      !["completed", "skipped", "rescheduled"].includes(m.status),
  ))
    dates.add(mission.date);
  return [...dates]
    .filter((date) => !closed.has(date) && !movedAway.has(date))
    .sort();
}
export function rescueOptions(
  journey: Journey,
  today = localDate(),
  missions: Mission[] = [],
): RescueOption[] {
  const remaining = Math.max(0, journey.targetValue - journey.currentValue);
  const dates = recoverySessionDates(journey, today, missions);
  const sessions = dates.length;
  const whole = usesWholeUnits(journey);
  const baseline = plannedSessionQuantity(journey);
  const fallbackQuantity = remaining / Math.max(1, sessions);
  const quantity = Math.min(
    remaining,
    baseline > 0
      ? baseline
      : whole
        ? Math.ceil(fallbackQuantity)
        : fallbackQuantity,
  );
  const limitDate = addDays(journey.startDate, 3659);
  const futureDates = recoverySessionDates(journey, today, missions, limitDate);
  const neededSlots =
    quantity > 0 ? Math.max(1, Math.ceil(remaining / quantity - 1e-9)) : 0;
  const earliestCapacityDate = futureDates[neededSlots - 1];
  const proposedDate = addDays(
    journey.targetDate > today ? journey.targetDate : today,
    7,
  );
  const extendDate =
    earliestCapacityDate && earliestCapacityDate > proposedDate
      ? earliestCapacityDate
      : proposedDate;
  const extensionDates = futureDates.filter((date) => date <= extendDate);
  const extensionFeasible =
    remaining > 0 &&
    !!earliestCapacityDate &&
    extendDate <= limitDate &&
    extensionDates.length > 0;
  const extendedQuantity = extensionFeasible
    ? Math.min(
        quantity,
        whole
          ? Math.ceil(remaining / extensionDates.length)
          : remaining / extensionDates.length,
      )
    : quantity;
  const requiredQuantity = sessions
    ? whole
      ? Math.ceil(remaining / sessions)
      : remaining / sessions
    : Infinity;
  const gradualQuantity = Math.max(quantity, requiredQuantity);
  const maxIncrease = journey.category === "fitness" ? 1 : 1.1;
  const gradualFeasible =
    remaining > 0 &&
    sessions > 0 &&
    gradualQuantity <= quantity * maxIncrease + 1e-9;
  const gradualMinutes = Math.min(
    480,
    Math.max(
      journey.sessionMinutes,
      Math.floor(
        journey.sessionMinutes *
          Math.min(
            maxIncrease,
            gradualQuantity / Math.max(quantity, Number.EPSILON),
          ),
      ),
    ),
  );
  const lighterQuantity = whole
    ? Math.max(1, Math.floor(quantity * 0.75))
    : quantity * 0.75;
  const rebuiltSchedule = {
    ...journey.schedule,
    kind: "weekdays" as const,
    weekdays: [2, 4, 6],
    restDays: [0],
  };
  const rebuiltSessions = recoverySessionDates(
    { ...journey, schedule: rebuiltSchedule },
    today,
    missions,
  ).length;
  const number = (value: number) =>
    Number.isFinite(value) ? formatNumber(value) : "unavailable";
  const before = `${number(remaining)} ${journey.unit} remaining · ${sessions} available sessions · ${number(quantity)} ${journey.unit}/session · ${journey.sessionMinutes} min · due ${journey.targetDate}`;
  return [
    {
      kind: "extend",
      title: "Give yourself more time",
      explanation: extensionFeasible
        ? "Distribute the remaining work across more available sessions without increasing the planned work per session."
        : "This schedule has too few future dates within the supported ten-year planning window. Rebuild your available days or choose a different deadline.",
      before,
      after: extensionFeasible
        ? `${extensionDates.length} sessions through ${extendDate} · ${number(extendedQuantity)} ${journey.unit}/session · ${journey.sessionMinutes} min`
        : "A deadline extension alone cannot fit the remaining work.",
      feasible: extensionFeasible,
      patch: {
        targetDate: extendDate,
        sessionQuantity: Math.max(Number.EPSILON, extendedQuantity),
      },
    },
    {
      kind: "gradual",
      title: "Catch up gradually",
      explanation: gradualFeasible
        ? journey.category === "fitness"
          ? "The remaining work fits without increasing workout intensity."
          : "The remaining work fits with at most a ten percent increase in planned work and time per session. Review whether this fits your capacity."
        : journey.category === "fitness"
          ? "Finishing by this deadline would require more work per session. Choose more time or a different rhythm instead of increasing workout intensity."
          : "This deadline would require more than a ten percent workload increase, or no available sessions remain. Choose more time or rebuild your schedule.",
      before,
      after: gradualFeasible
        ? `${sessions} sessions × ${number(gradualQuantity)} ${journey.unit} · ${gradualMinutes} min/session · due ${journey.targetDate}`
        : `Required: ${number(requiredQuantity)} ${journey.unit}/session; supported maximum ${number(whole ? Math.floor(quantity * maxIncrease) : quantity * maxIncrease)}.`,
      feasible: gradualFeasible,
      patch: {
        sessionMinutes: gradualMinutes,
        sessionQuantity: Number.isFinite(gradualQuantity)
          ? Math.max(Number.EPSILON, gradualQuantity)
          : Math.max(Number.EPSILON, quantity),
      },
    },
    {
      kind: "lighter",
      title: "Make the next steps lighter",
      explanation: whole
        ? "Shorten sessions and reduce the work where possible, without splitting a whole item. This stays in place until you restore the plan."
        : "Reduce assigned work and session time by a quarter until you explicitly restore the plan. A gentler pace may require a later deadline; no automatic workload increase is scheduled.",
      before,
      after: `${Math.max(1, Math.floor(journey.sessionMinutes * 0.75))} min per session · work per session (${journey.unit}): up to ${number(lighterQuantity)}. ${lighterQuantity * sessions >= remaining ? "Your remaining work fits this schedule." : "Review the deadline: your remaining work may not fit."}`,
      feasible: remaining > 0 && sessions > 0,
      patch: {
        sessionMinutes: Math.max(1, Math.floor(journey.sessionMinutes * 0.75)),
        sessionQuantity: Math.max(Number.EPSILON, lighterQuantity),
      },
    },
    {
      kind: "rebuild",
      title: "Try a fresh weekly rhythm",
      explanation:
        "Use Tuesday, Thursday and Saturday. Review or edit the proposed days before confirming. Completed work and existing manual moves are preserved.",
      before,
      after: `Tuesday, Thursday, Saturday · ${rebuiltSessions} available sessions · ${number(quantity)} ${journey.unit}/session · fits ${number(Math.min(remaining, quantity * rebuiltSessions))} of ${number(remaining)} remaining ${journey.unit}.`,
      feasible: remaining > 0 && rebuiltSessions > 0,
      patch: {
        schedule: rebuiltSchedule,
        sessionQuantity: Math.max(Number.EPSILON, quantity),
      },
    },
    {
      kind: "pause",
      title: "Take a planned pause",
      explanation:
        "Stop new sessions while you take a break. Resume when you are ready; completed work stays.",
      before,
      after: "Journey paused. Review the deadline when you resume.",
      feasible: remaining > 0 && journey.status !== "paused",
      patch: { status: "paused" },
    },
  ];
}
