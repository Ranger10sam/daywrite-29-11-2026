import { BackupSchema } from "./schema";
import { recalculateJourney } from "./engine";
import type { DaywriteData } from "./types";

export function exportBackup(data: DaywriteData): string {
  const { outbox: _outbox, ...backup } = data;
  return JSON.stringify(BackupSchema.parse(backup), null, 2);
}
export function previewImport(text: string) {
  if (text.length > 25_000_000)
    throw new Error("This backup is too large (maximum 25 MB).");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(
      "This file is not valid JSON. Your existing data is unchanged.",
    );
  }
  const parsed = BackupSchema.safeParse(json);
  if (!parsed.success)
    throw new Error(
      `Invalid or unsupported backup: ${parsed.error.issues[0]?.message || "schema mismatch"}`,
    );
  const backup = parsed.data;
  const journeyIds = new Set(backup.journeys.map((j) => j.id));
  if (journeyIds.size !== backup.journeys.length)
    throw new Error("Backup contains duplicate journeys.");
  if (backup.journeys.some((j) => j.ownerId !== backup.ownerId))
    throw new Error("Backup contains journeys for a different owner.");
  if (
    backup.journeys.some(
      (j) =>
        new Set(j.milestones.map((m) => m.id)).size !== j.milestones.length,
    )
  )
    throw new Error("Backup contains duplicate milestones.");
  for (const collection of [
    backup.missions,
    backup.notes,
    backup.progressEntries,
    backup.revisions,
  ]) {
    if (new Set(collection.map((row) => row.id)).size !== collection.length)
      throw new Error("Backup contains duplicate records.");
    if (collection.some((row) => !journeyIds.has(row.journeyId)))
      throw new Error("Backup contains records without a journey.");
  }
  const missionIds = new Set(backup.missions.map((m) => m.id));
  if (
    backup.progressEntries.some(
      (p) => p.missionId && !missionIds.has(p.missionId),
    )
  )
    throw new Error("Backup contains progress without its mission.");
  const missions = new Map(backup.missions.map((m) => [m.id, m]));
  if (
    backup.progressEntries.some(
      (p) =>
        p.missionId && missions.get(p.missionId)?.journeyId !== p.journeyId,
    )
  )
    throw new Error("Backup links progress to a different journey.");
  if (
    backup.revisions.some(
      (r) => r.before.id !== r.journeyId || r.after.id !== r.journeyId,
    )
  )
    throw new Error("Backup contains inconsistent plan history.");
  return {
    backup,
    journeys: backup.journeys.length,
    missions: backup.missions.length,
    notes: backup.notes.length,
    progressEntries: backup.progressEntries.length,
  };
}
export function mergeBackup(data: DaywriteData, text: string): DaywriteData {
  const { backup } = previewImport(text);
  const merge = <T extends { id: string }>(
    current: T[],
    incoming: T[],
  ): T[] => {
    const ids = new Set(current.map((r) => r.id));
    return [...current, ...incoming.filter((r) => !ids.has(r.id))];
  };
  const progressEntries = merge(data.progressEntries, backup.progressEntries);
  const missions = merge(data.missions, backup.missions);
  const journeys = merge(
    data.journeys,
    backup.journeys.map((j) => ({ ...j, ownerId: data.ownerId })),
  ).map((j) => recalculateJourney(j, progressEntries, missions));
  // Preferences may be imported, but neither entitlements nor consent are restored from a file.
  return {
    ...data,
    journeys,
    progressEntries,
    missions,
    notes: merge(data.notes, backup.notes),
    revisions: merge(
      data.revisions,
      backup.revisions.map((r) => ({
        ...r,
        before: { ...r.before, ownerId: data.ownerId },
        after: { ...r.after, ownerId: data.ownerId },
      })),
    ),
    preferences: {
      ...backup.preferences,
      analyticsConsent: data.preferences.analyticsConsent,
      freeEditableJourneyIds: data.preferences.freeEditableJourneyIds,
    },
    updatedAt: new Date().toISOString(),
  };
}
