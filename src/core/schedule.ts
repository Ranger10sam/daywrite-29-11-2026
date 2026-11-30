import type { Journey, Mission, Schedule } from "./types";
import { wallClockInstant } from "./time";

const DAY = 86_400_000;
export function localDate(date = new Date(), timezone?: string): string {
  if (timezone) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    return `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}-${parts.find((p) => p.type === "day")!.value}`;
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function isDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY,
  );
}
export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}
export function defaultSchedule(
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
): Schedule {
  return {
    kind: "weekdays",
    weekdays: [1, 3, 5],
    everyN: 2,
    weeklyFrequency: 3,
    dates: [],
    restDays: [0],
    breaks: [],
    time: "18:00",
    timezone,
  };
}
export function isRestDay(date: string, schedule: Schedule): boolean {
  return (
    schedule.restDays.includes(weekday(date)) ||
    schedule.breaks.some((b) => date >= b.start && date <= b.end)
  );
}
export function isScheduled(
  date: string,
  start: string,
  end: string,
  schedule: Schedule,
): boolean {
  if (date < start || date > end || isRestDay(date, schedule)) return false;
  const day = weekday(date);
  switch (schedule.kind) {
    case "daily":
      return true;
    case "weekdays":
      return schedule.weekdays.includes(day);
    case "everyN":
      return daysBetween(start, date) % Math.max(1, schedule.everyN) === 0;
    case "dates":
      return schedule.dates.includes(date);
    case "weeklyFrequency": {
      // Spread requested occurrences across available weekdays in a stable Monday-based order.
      const available = [1, 2, 3, 4, 5, 6, 0].filter(
        (d) =>
          !schedule.restDays.includes(d) &&
          (!schedule.weekdays.length || schedule.weekdays.includes(d)),
      );
      const count = Math.min(schedule.weeklyFrequency, available.length);
      const selected = Array.from(
        { length: count },
        (_, i) => available[Math.floor((i * available.length) / count)],
      );
      return selected.includes(day);
    }
  }
}
export function scheduledDates(
  journey: Pick<Journey, "startDate" | "targetDate" | "schedule" | "status">,
  from: string,
  count = 7,
): string[] {
  if (journey.status !== "active") return [];
  const dates: string[] = [];
  for (
    let date = from < journey.startDate ? journey.startDate : from,
      attempts = 0;
    date <= journey.targetDate && attempts < 3660 && dates.length < count;
    date = addDays(date, 1), attempts++
  ) {
    if (
      isScheduled(date, journey.startDate, journey.targetDate, journey.schedule)
    )
      dates.push(date);
  }
  return dates;
}
const countCache = new Map<string, number>();
export function scheduledCount(
  journey: Pick<Journey, "startDate" | "targetDate" | "schedule">,
): number {
  const key = JSON.stringify([
    journey.startDate,
    journey.targetDate,
    journey.schedule,
  ]);
  const cached = countCache.get(key);
  if (cached !== undefined) return cached;
  let count = 0;
  for (
    let date = journey.startDate, attempts = 0;
    date <= journey.targetDate && attempts < 3660;
    date = addDays(date, 1), attempts++
  )
    if (
      isScheduled(date, journey.startDate, journey.targetDate, journey.schedule)
    )
      count++;
  if (countCache.size >= 128)
    countCache.delete(countCache.keys().next().value!);
  countCache.set(key, count);
  return count;
}
export function stableOccurrenceId(journeyId: string, date: string): string {
  // Deterministic UUID-format hash, independent of timezone offsets and generation order.
  const input = `${journeyId}:${date}`;
  let a = 2166136261,
    b = 2246822507,
    c = 3266489909,
    d = 668265263;
  for (let i = 0; i < input.length; i++) {
    const n = input.charCodeAt(i);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b ^ n, 3266489917);
    c = Math.imul(c ^ n, 668265263);
    d = Math.imul(d ^ n, 374761393);
  }
  const hex = [a, b, c, d]
    .map((v) => (v >>> 0).toString(16).padStart(8, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export function isMissed(mission: Mission, today: string): boolean {
  return (
    mission.date < today &&
    (mission.status === "scheduled" || mission.status === "in_progress")
  );
}
export function detectConflicts(
  journeys: Journey[],
  date: string,
  referenceTimezone = journeys[0]?.schedule.timezone ?? "UTC",
): [string, string][] {
  const seen = new Set<string>();
  return sessionOverlaps(journeys, date, referenceTimezone).flatMap(([a, b]) => {
    const key = [a.id, b.id].sort().join(":");
    if (seen.has(key)) return [];
    seen.add(key);
    return [[a.id, b.id]];
  });
}

export function sessionOverlaps(
  journeys: Journey[],
  date: string,
  referenceTimezone: string,
) {
  if (!isDate(date)) return [];
  const sessions: { id: string; start: number; end: number }[] = [];
  for (const journey of journeys.filter((j) => j.status === "active"))
    for (let offset = -2; offset <= 2; offset++) {
      const localDay = addDays(date, offset);
      if (
        !isScheduled(
          localDay,
          journey.startDate,
          journey.targetDate,
          journey.schedule,
        )
      )
        continue;
      const instant = wallClockInstant(
        localDay,
        journey.schedule.time,
        journey.schedule.timezone,
      );
      if (!instant) continue;
      const start = instant.getTime(),
        end = start + journey.sessionMinutes * 60000;
      if (
        localDate(new Date(start), referenceTimezone) <= date &&
        localDate(new Date(end - 1), referenceTimezone) >= date
      )
        sessions.push({ id: journey.id, start, end });
    }
  const conflicts: [typeof sessions[number], typeof sessions[number]][] = [];
  for (let i = 0; i < sessions.length; i++)
    for (let k = i + 1; k < sessions.length; k++) {
      const a = sessions[i]!,
        b = sessions[k]!;
      if (
        a.id !== b.id &&
        a.start < b.end &&
        b.start < a.end
      ) {
        conflicts.push([a, b]);
      }
    }
  return conflicts;
}
