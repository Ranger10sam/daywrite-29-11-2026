import { z } from "zod";
import {
  JourneySchema,
  MissionSchema,
  NoteSchema,
  PreferencesSchema,
  ProgressEntrySchema,
  RevisionSchema,
} from "../../core/schema";
import { recalculateJourney, uuid } from "../../core/engine";
import type { DaywriteData, OutboxOperation } from "../../core/types";

const entities = [
  "journeys",
  "mission_occurrences",
  "progress_entries",
  "journey_notes",
  "user_preferences",
  "plan_revisions",
] as const;
const ServerRecordSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  version: z.number().int().positive(),
  updated_at: z.string(),
  deleted_at: z.string().nullable().optional(),
  data: z.record(z.string(), z.unknown()),
});
const SyncResponseSchema = z.object({
  results: z.array(
    z.object({
      id: z.string().uuid(),
      status: z.enum(["applied", "duplicate", "conflict"]),
      record: ServerRecordSchema.nullish(),
    }),
  ),
  changes: z.array(
    z.object({ entity: z.enum(entities), record: ServerRecordSchema }),
  ),
  cursor: z.string().regex(/^\d+$/),
  hasMore: z.boolean().optional(),
});
type ServerRecord = z.infer<typeof ServerRecordSchema>;
export type SyncRequest = {
  operations: {
    id: string;
    entity: OutboxOperation["entity"];
    recordId: string;
    baseVersion: number;
    kind: "upsert" | "delete";
    payload: unknown;
  }[];
  cursor: string;
};
export type SyncTransport = (request: SyncRequest) => Promise<unknown>;

/** Network-independent, durable queue processing. Save the returned state atomically. */
export async function synchronizeData(
  input: DaywriteData,
  transport: SyncTransport,
  now = new Date(),
): Promise<{
  data: DaywriteData;
  status: "Synced" | "Saved on device" | "Sync needs attention";
  hasMore: boolean;
}> {
  let data = JSON.parse(JSON.stringify(input)) as DaywriteData;
  const blockedRecords = new Set<string>();
  const pending: OutboxOperation[] = [];
  for (const operation of data.outbox) {
    const key = `${operation.entity}:${operation.entityId}`;
    if (blockedRecords.has(key)) continue;
    blockedRecords.add(key);
    if (
      operation.status === "pending" &&
      new Date(operation.nextAttemptAt) <= now &&
      pending.length < 50
    )
      pending.push(operation);
  }
  try {
    const response = SyncResponseSchema.parse(
      await transport({
        operations: pending.map((o) => ({
          id: o.id,
          entity: o.entity,
          recordId: o.entityId,
          baseVersion: o.baseVersion,
          kind: o.kind,
          payload: o.payload,
        })),
        cursor: data.syncCursor ?? "0",
      }),
    );
    const submitted = new Set(pending.map((o) => o.id));
    const acknowledged = new Map<
      string,
      { entity: OutboxOperation["entity"]; record?: ServerRecord | null }
    >();
    for (const result of response.results) {
      if (!submitted.has(result.id))
        throw new Error("Sync returned an unexpected operation.");
      const operation = data.outbox.find((o) => o.id === result.id)!;
      if (result.record && result.record.owner_id !== data.ownerId)
        throw new Error("Sync returned a record for another account.");
      if (result.status === "conflict") {
        operation.status = "conflict";
        operation.error =
          "This record changed on another device. Choose which version to keep.";
        operation.serverRecord = result.record;
      } else {
        data.outbox = data.outbox.filter((o) => o.id !== operation.id);
        acknowledged.set(`${operation.entity}:${operation.entityId}`, {
          entity: operation.entity,
          record: result.record,
        });
      }
    }
    for (const [key, acknowledgment] of acknowledged)
      if (
        acknowledgment.record &&
        !data.outbox.some((o) => `${o.entity}:${o.entityId}` === key)
      )
        applyRecord(data, acknowledgment.entity, acknowledgment.record, true);
    for (const change of response.changes) {
      if (change.record.owner_id !== data.ownerId)
        throw new Error("Sync returned a record for another account.");
      // Pending local work wins visibility until an explicit conflict decision is made.
      if (
        data.outbox.some(
          (o) => o.entity === change.entity && o.entityId === change.record.id,
        )
      )
        continue;
      applyRecord(data, change.entity, change.record);
    }
    data.journeys = data.journeys.map((j) =>
      recalculateJourney(j, data.progressEntries, data.missions),
    );
    data.syncCursor = response.cursor;
    data.updatedAt = now.toISOString();
    return {
      data,
      status: data.outbox.some((o) => o.status === "conflict")
        ? "Sync needs attention"
        : data.outbox.length || response.hasMore
          ? "Saved on device"
          : "Synced",
      hasMore: !!response.hasMore,
    };
  } catch (error) {
    // Treat an invalid/partial response as one failed attempt; never commit half a pull.
    data = JSON.parse(JSON.stringify(input)) as DaywriteData;
    for (const operation of data.outbox.filter((o) =>
      pending.some((p) => p.id === o.id),
    )) {
      operation.attempts++;
      operation.error = (
        error instanceof Error
          ? error.message
          : "Sync is temporarily unavailable."
      ).slice(0, 2000);
      operation.nextAttemptAt = new Date(
        now.getTime() +
          Math.min(3_600_000, 1000 * 2 ** Math.min(operation.attempts, 12)),
      ).toISOString();
    }
    return { data, status: "Sync needs attention", hasMore: false };
  }
}

function applyRecord(
  data: DaywriteData,
  entity: OutboxOperation["entity"],
  record: ServerRecord,
  force = false,
): void {
  const payload = {
    ...record.data,
    id: record.id,
    version: record.version,
    updatedAt: record.updated_at,
  };
  if (entity === "user_preferences") {
    if (
      !record.deleted_at &&
      (force || record.version >= (data.preferencesVersion ?? 0))
    ) {
      data.preferences = {
        ...PreferencesSchema.parse(record.data),
        analyticsConsent: data.preferences.analyticsConsent,
      };
      data.preferencesVersion = record.version;
    }
    return;
  }
  const key = {
    journeys: "journeys",
    mission_occurrences: "missions",
    progress_entries: "progressEntries",
    journey_notes: "notes",
    plan_revisions: "revisions",
  }[entity] as
    "journeys" | "missions" | "progressEntries" | "notes" | "revisions";
  const tombstoneKey = `${entity}:${record.id}`;
  const knownTombstone = data.syncTombstoneVersions?.[tombstoneKey] ?? 0;
  const existing = data[key].find((row) => row.id === record.id);
  const existingVersion =
    existing && "version" in existing ? existing.version : existing ? 1 : 0;
  if (
    !force &&
    (existingVersion > record.version ||
      knownTombstone > record.version ||
      (!record.deleted_at && knownTombstone >= record.version))
  )
    return;
  if (record.deleted_at) {
    data.syncTombstoneVersions = {
      ...data.syncTombstoneVersions,
      [tombstoneKey]: record.version,
    };
    if (entity === "journeys") {
      data.journeys = data.journeys.filter((j) => j.id !== record.id);
      data.missions = data.missions.filter((m) => m.journeyId !== record.id);
      data.notes = data.notes.filter((n) => n.journeyId !== record.id);
      data.progressEntries = data.progressEntries.filter(
        (p) => p.journeyId !== record.id,
      );
      data.revisions = data.revisions.filter((r) => r.journeyId !== record.id);
    } else
      (data[key] as { id: string }[]) = data[key].filter(
        (row) => row.id !== record.id,
      );
    return;
  }
  const schema = {
    journeys: JourneySchema,
    mission_occurrences: MissionSchema,
    progress_entries: ProgressEntrySchema,
    journey_notes: NoteSchema,
    plan_revisions: RevisionSchema,
  }[entity];
  const parsed = schema.parse(payload);
  if (
    entity === "journeys" &&
    "ownerId" in parsed &&
    parsed.ownerId !== data.ownerId
  )
    throw new Error("Journey owner does not match the signed-in user.");
  const rows = data[key] as { id: string; version?: number }[];
  const index = rows.findIndex((row) => row.id === record.id);
  if (index < 0) rows.push(parsed);
  else if (force || (rows[index]!.version ?? 1) <= record.version)
    rows[index] = parsed;
}

export function getConflictPreview(data: DaywriteData, operationId: string) {
  const operation = data.outbox.find(
    (o) => o.id === operationId && o.status === "conflict",
  );
  if (!operation) throw new Error("Conflict not found.");
  const group = data.outbox.filter(
    (o) => o.entity === operation.entity && o.entityId === operation.entityId,
  );
  const latest = group[group.length - 1]!;
  const observed = group
    .flatMap((o) =>
      o.serverRecord == null ? [] : [ServerRecordSchema.parse(o.serverRecord)],
    )
    .sort((a, b) => b.version - a.version);
  if (observed.some((record) => record.owner_id !== data.ownerId))
    throw new Error("Cannot resolve another account’s data.");
  const server = observed[0] ?? null;
  const current =
    operation.entity === "user_preferences"
      ? data.preferences
      : {
          journeys: data.journeys,
          mission_occurrences: data.missions,
          progress_entries: data.progressEntries,
          journey_notes: data.notes,
          plan_revisions: data.revisions,
        }[operation.entity].find((row) => row.id === operation.entityId);
  return {
    entity: operation.entity,
    entityId: operation.entityId,
    localKind: latest.kind,
    local: latest.kind === "delete" ? {} : (current ?? latest.payload),
    server,
    serverVersion: server?.version ?? 0,
    operationIds: group.map((o) => o.id),
  };
}

export function resolveSyncConflict(
  input: DaywriteData,
  operationId: string,
  choice: "local" | "server",
): DaywriteData {
  const data = JSON.parse(JSON.stringify(input)) as DaywriteData;
  const operation = data.outbox.find(
    (o) => o.id === operationId && o.status === "conflict",
  );
  if (!operation) throw new Error("Conflict not found.");
  const preview = getConflictPreview(data, operationId);
  const record = preview.server;
  if (record && record.owner_id !== data.ownerId)
    throw new Error("Cannot resolve another account’s data.");
  if (
    record &&
    choice === "local" &&
    ["progress_entries", "plan_revisions"].includes(operation.entity)
  )
    throw new Error(
      "Progress and plan history are append-only. Keep server history and add a new entry.",
    );
  data.outbox = data.outbox.filter(
    (o) =>
      !(o.entity === operation.entity && o.entityId === operation.entityId),
  );
  if (choice === "server")
    applyRecord(
      data,
      operation.entity,
      record ?? {
        id: operation.entityId,
        owner_id: data.ownerId,
        version: 1,
        updated_at: new Date().toISOString(),
        deleted_at: new Date().toISOString(),
        data: {},
      },
      true,
    );
  else
    data.outbox.push({
      ...operation,
      id: uuid(),
      kind: preview.localKind,
      payload: preview.local,
      baseVersion: preview.serverVersion,
      status: "pending",
      attempts: 0,
      nextAttemptAt: new Date().toISOString(),
      error: undefined,
      serverRecord: undefined,
    });
  data.journeys = data.journeys.map((j) =>
    recalculateJourney(j, data.progressEntries, data.missions),
  );
  data.updatedAt = new Date().toISOString();
  return data;
}
