import { Platform } from "react-native";
import { measurableMilestones } from "../../core/measurement";
import type { Entitlement, Journey, Mission } from "../../core/types";

let snapshotQueue: Promise<unknown> = Promise.resolve();
let snapshotRevision = 0;

export interface WidgetSnapshot {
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
export function buildWidgetSnapshot(
  journeys: Journey[],
  missions: Mission[],
  entitlement: Entitlement,
  timezone: string,
  selectedJourneyId?: string,
): WidgetSnapshot {
  const active = journeys.filter((j) => j.status === "active");
  return {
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
