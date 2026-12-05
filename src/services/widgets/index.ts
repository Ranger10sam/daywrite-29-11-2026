import { hasPro } from "../../core/engine";
import {
  habitDefinitions,
  habitCompletion,
  scheduledOn,
  isPaused,
  type HabitRecord,
} from "../../journal/habits";
import { shiftDay } from "../../journal/metrics";
import type { Entry } from "../../journal/model";
import { Platform } from "react-native";
import type { Companion } from "../../core/companion-schema";
import {
  nextSteps,
  nodeValue,
  nodePercent,
  liveActivities,
} from "../../core/companion";
import { localDate } from "../../core/schedule";
import { measurableMilestones } from "../../core/measurement";
import type { Entitlement, Journey, Mission } from "../../core/types";

type EntryMood = NonNullable<Entry["mood"]>;

let snapshotQueue: Promise<unknown> = Promise.resolve();
let snapshotRevision = 0;

export interface WidgetSnapshot {
  journal?: {
    date: string;
    pages: number;
    moodsByDay?: Record<string, Partial<Record<EntryMood, number>>>;
    moments: Record<string, number>;
    routine: Record<string, { planned: number; done: number }>;
  };
  guidance?: { title: string; minutes: number; url: string };
  companionSummary?: string;
  version: 1;
  timezone: string;
  selectedJourneyId: string | null;
  updatedAt: string;
  pro: boolean;
  proExpiresAt: string | null;
  journeys: {
    id: string;
    title: string;
    currentValue: number;
    targetValue: number;
    unit: string;
    nextMilestone: string;
    url?: string;
    progressPercent?: number;
  }[];
  missions: {
    id: string;
    journeyId: string;
    journeyTitle: string;
    title: string;
    date: string;
    minutes: number;
    status: string;
  }[];
}
export function buildJournalWidget(
  date: string,
  timezone: string,
  entries: Entry[],
  records: HabitRecord[],
  owner: string,
  entitlement: Entitlement,
): WidgetSnapshot {
  const moments: Record<string, number> = {};
  const since = shiftDay(date, -6);
  const pro = hasPro(entitlement);
  const moodsByDay: Record<string, Partial<Record<EntryMood, number>>> = {};
  const owned = entries.filter((e) => e.ownerId === owner);
  for (const entry of owned)
    if (entry.date >= since && entry.date <= date) {
      moments[entry.date] = (moments[entry.date] ?? 0) + 1;
      if (pro && entry.mood) {
        const counts = (moodsByDay[entry.date] ??= {});
        counts[entry.mood] = (counts[entry.mood] ?? 0) + 1;
      }
    }
  const habits = habitDefinitions(owned, records, owner);
  const routine: Record<string, { planned: number; done: number }> = {};
  // Cache upcoming schedules so the launcher can roll over while Daywrite is closed.
  for (let offset = pro ? -6 : 0; offset < 8; offset++) {
    const day = shiftDay(date, offset);
    let planned = 0,
      done = 0;
    for (const habit of habits) {
      if ((habit.archivedOn && habit.archivedOn <= day) || isPaused(habit, day))
        continue;
      const once = habit.space.kind === "once";
      if (!scheduledOn(habit, day) && !(once && habit.space.date < day))
        continue;
      const status = habitCompletion(habit, owned, records, day);
      if (once && status.done && status.date !== day) continue;
      planned++;
      if (status.done) done++;
    }
    routine[day] = { planned, done };
  }
  return {
    version: 1,
    timezone,
    updatedAt: new Date().toISOString(),
    selectedJourneyId: null,
    pro,
    proExpiresAt: entitlement.expiresAt,
    journeys: [],
    missions: [],
    journal: {
      date,
      pages: moments[date] ?? 0,
      ...(pro ? { moodsByDay } : {}),
      moments,
      routine,
    },
  };
}
export function buildWidgetSnapshot(
  journeys: Journey[],
  missions: Mission[],
  entitlement: Entitlement,
  timezone: string,
  selectedJourneyId?: string,
  companion?: Companion,
): WidgetSnapshot {
  const active = journeys.filter((j) => j.status === "active");
  const snapshot: WidgetSnapshot = {
    version: 1,
    timezone,
    selectedJourneyId: selectedJourneyId ?? active[0]?.id ?? null,
    updatedAt: new Date().toISOString(),
    pro:
      entitlement.source === "server" &&
      entitlement.pro &&
      Boolean(
        entitlement.expiresAt && Date.parse(entitlement.expiresAt) > Date.now(),
      ),
    proExpiresAt: entitlement.expiresAt,
    journeys: active.map((j) => ({
      id: j.id,
      title: j.title,
      currentValue: j.currentValue,
      targetValue: j.targetValue,
      unit: j.unit,
      nextMilestone:
        measurableMilestones(j).find((m) => !m.completed)?.title ??
        "All milestones reached",
    })),
    missions: missions
      .filter((m) => active.some((j) => j.id === m.journeyId))
      .slice(-250)
      .map((m) => ({
        id: m.id,
        journeyId: m.journeyId,
        journeyTitle: active.find((j) => j.id === m.journeyId)?.title ?? "",
        title: m.title,
        date: m.date,
        minutes: m.minutes,
        status: m.status,
      })),
  };
  if (companion?.nodes.length) {
    const today = localDate(new Date(), timezone);
    const reserved = missions
      .filter(
        (m) =>
          m.date === today &&
          !["completed", "skipped", "rescheduled"].includes(m.status) &&
          active.some((j) => j.id === m.journeyId),
      )
      .reduce((s, m) => s + m.minutes, 0);
    const step = nextSteps(companion, today, reserved).steps.find(
      (s) => s.minutes > 0,
    );
    if (step)
      snapshot.guidance = {
        title: step.node.title,
        minutes: step.minutes,
        url: "daywrite://",
      };
    snapshot.companionSummary = `${liveActivities(companion).filter((a) => a.date === today).length} activities recorded today. Open Daywrite to review your next step.`;
    snapshot.journeys.push(
      ...companion.nodes
        .filter((n) => !n.parentId && !n.paused)
        .map((n) => ({
          id: n.id,
          title: n.title,
          currentValue: nodeValue(companion, n.id),
          targetValue: n.target,
          unit: n.unit,
          nextMilestone: "Review your roadmap",
          url: "daywrite://",
          progressPercent: nodePercent(companion, n),
        })),
    );
    snapshot.selectedJourneyId ??= snapshot.journeys[0]?.id ?? null;
  }
  return snapshot;
}
export async function updateWidgetSnapshot(
  snapshot: WidgetSnapshot,
): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const revision = ++snapshotRevision;
  const serialized = JSON.stringify(snapshot);
  const task = snapshotQueue.then(async () => {
    if (revision !== snapshotRevision) return false;
    const { default: native } = await import(
      "../../../modules/daywrite-widgets"
    );
    if (!native) return false;
    await native.updateSnapshot(serialized);
    return true;
  });
  snapshotQueue = task.catch(() => undefined);
  return task;
}
export async function clearWidgetSnapshot(): Promise<void> {
  if (Platform.OS !== "android") return;
  ++snapshotRevision;
  const task = snapshotQueue.then(async () => {
    const { default: native } = await import(
      "../../../modules/daywrite-widgets"
    );
    await native?.clearSnapshot();
  });
  snapshotQueue = task.catch(() => undefined);
  await task;
}
