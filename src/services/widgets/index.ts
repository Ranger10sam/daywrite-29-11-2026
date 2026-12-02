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

let snapshotQueue: Promise<unknown> = Promise.resolve();
let snapshotRevision = 0;

export interface WidgetSnapshot {
  journal?: { date: string; pages: number };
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
  entries: { date: string }[],
): WidgetSnapshot {
  return {
    version: 1,
    timezone,
    updatedAt: new Date().toISOString(),
    selectedJourneyId: null,
    pro: false,
    proExpiresAt: null,
    journeys: [],
    missions: [],
    journal: {
      date,
      pages: entries.filter((entry) => entry.date === date).length,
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
    const { default: native } =
      await import("../../../modules/daywrite-widgets");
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
    const { default: native } =
      await import("../../../modules/daywrite-widgets");
    await native?.clearSnapshot();
  });
  snapshotQueue = task.catch(() => undefined);
  await task;
}
