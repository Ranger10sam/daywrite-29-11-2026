import type { DaywriteData, Journey, Mission } from "./types";
import {
  addDays,
  daysBetween,
  isMissed,
  localDate,
  scheduledCount,
  weekday,
} from "./schedule";

/** Every numerical comparison stays inside one journey's measurement unit. */
export function journeyInsights(
  data: DaywriteData,
  journey: Journey,
  today = localDate(new Date(), journey.schedule.timezone),
) {
  const missions = [
    ...new Map(
      data.missions
        .filter((m) => m.journeyId === journey.id)
        .map((m) => [m.id, m]),
    ).values(),
  ];
  const manual = [
    ...new Map(
      data.progressEntries
        .filter((p) => p.journeyId === journey.id && !p.missionId)
        .map((p) => [p.id, p]),
    ).values(),
  ];
  const recent = missions.filter(
    (m) =>
      m.date >= addDays(today, -27) &&
      m.date <= today &&
      m.status !== "rescheduled",
  );
  const unitsInRange = (start: string, end: string) =>
    Math.max(
      0,
      manual
        .filter((p) => p.date >= start && p.date <= end)
        .reduce((sum, p) => sum + p.value, 0) +
        missions
          .filter((m) => m.date >= start && m.date <= end)
          .reduce((sum, m) => sum + m.actualValue, 0),
    );
  const thisWeek = unitsInRange(addDays(today, -6), today);
  const previousWeek = unitsInRange(addDays(today, -13), addDays(today, -7));
  const weekdays = Array.from({ length: 7 }, (_, day) => {
    const due = recent.filter((m) => weekday(m.date) === day);
    const completed = due.filter((m) => m.status === "completed").length;
    return {
      day,
      scheduled: due.length,
      completed,
      adherence: due.length ? (completed / due.length) * 100 : null,
    };
  });
  const strongestDay =
    weekdays
      .filter((d) => d.scheduled >= 2 && d.completed > 0)
      .sort(
        (a, b) =>
          (b.adherence ?? 0) - (a.adherence ?? 0) || b.completed - a.completed,
      )[0] ?? null;
  const slots = new Map<
    string,
    { time: string; timezone: string; scheduled: number; missed: number }
  >();
  for (const mission of recent.filter(
    (m) => m.date < today && m.scheduledTime && m.timezone,
  )) {
    const key = `${mission.scheduledTime}:${mission.timezone}`;
    const slot = slots.get(key) ?? {
      time: mission.scheduledTime!,
      timezone: mission.timezone!,
      scheduled: 0,
      missed: 0,
    };
    slot.scheduled++;
    if (isMissed(mission, today) || mission.status === "skipped") slot.missed++;
    slots.set(key, slot);
  }
  const missedSlots = [...slots.values()]
    .filter((s) => s.missed >= 2)
    .sort((a, b) => b.missed - a.missed);
  const timed = recent.filter((m) => m.actualMinutes > 0);
  const sortedMinutes = timed.map((m) => m.actualMinutes).sort((a, b) => a - b);
  const middle = Math.floor(sortedMinutes.length / 2);
  const medianMinutes = sortedMinutes.length
    ? sortedMinutes.length % 2
      ? sortedMinutes[middle]!
      : (sortedMinutes[middle - 1]! + sortedMinutes[middle]!) / 2
    : null;
  const averagePlannedMinutes = timed.length
    ? timed.reduce((sum, m) => sum + m.minutes, 0) / timed.length
    : null;
  const averageActualMinutes = timed.length
    ? timed.reduce((sum, m) => sum + m.actualMinutes, 0) / timed.length
    : null;
  const workDates = [
    ...new Set(
      [
        ...manual
          .filter((p) => p.value > 0 || p.minutes > 0)
          .map((p) => p.date),
        ...missions
          .filter((m) => m.actualValue > 0 || m.actualMinutes > 0)
          .map((m) => m.date),
      ].filter((date) => date >= addDays(today, -27) && date <= today),
    ),
  ].sort();
  const observedDays = workDates.length
    ? daysBetween(workDates[0]!, today) + 1
    : 0;
  const actualRate = observedDays
    ? unitsInRange(workDates[0]!, today) / observedDays
    : 0;
  const remaining = Math.max(0, journey.targetValue - journey.currentValue);
  const forecastDays =
    actualRate > 0 ? Math.ceil(remaining / actualRate) : Infinity;
  const estimatedCompletion =
    remaining === 0
      ? null
      : workDates.length >= 3 && observedDays >= 3 && forecastDays <= 3650
        ? addDays(today, forecastDays)
        : null;
  const allPlannedSessions = scheduledCount(journey);
  const dueSessions =
    today < journey.startDate
      ? 0
      : scheduledCount({
          ...journey,
          targetDate: today < journey.targetDate ? today : journey.targetDate,
        });
  const plannedByToday = Math.min(
    journey.targetValue,
    journey.initialValue +
      (journey.sessionQuantity ??
        (journey.targetValue - journey.initialValue) /
          Math.max(1, allPlannedSessions)) *
        dueSessions,
  );
  return {
    thisWeek,
    previousWeek,
    weekDifference: thisWeek - previousWeek,
    weekChangePercent:
      previousWeek > 0
        ? ((thisWeek - previousWeek) / previousWeek) * 100
        : null,
    strongestDay,
    missedSlots,
    weekdays,
    medianMinutes,
    averagePlannedMinutes,
    averageActualMinutes,
    timedSessions: timed.length,
    workDays: workDates.length,
    observedDays,
    actualRate,
    estimatedCompletion,
    plannedByToday,
    paceDifference: journey.currentValue - plannedByToday,
  };
}

export function recommendationKey(
  journey: Journey,
  kind: string,
  missions: Mission[],
  today: string,
): string {
  const evidence = missions
    .filter(
      (m) =>
        m.journeyId === journey.id &&
        ((m.date >= addDays(today, -14) &&
          m.date <= today &&
          (m.date < today ||
            ["completed", "skipped", "partial"].includes(m.status))) ||
          (m.moveHistory ?? []).some((move) => {
            const date = localDate(
              new Date(move.createdAt),
              journey.schedule.timezone,
            );
            return date >= addDays(today, -14) && date <= today;
          })),
    )
    .map((m) => [
      m.id,
      m.date <= today ? m.status : "moved",
      m.date <= today ? m.minutes : null,
      m.date <= today ? m.actualMinutes : null,
      m.moveHistory?.length ?? 0,
    ]);
  // A stable bounded key: a new relevant outcome can produce a new recommendation.
  let hash = 2166136261;
  for (const char of JSON.stringify(evidence))
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `${journey.id}:${kind}:${(hash >>> 0).toString(16)}`;
}
