import { describe, expect, it } from "vitest";
import { createJourney, emptyData, uuid } from "../src/core/engine";
import { defaultSchedule } from "../src/core/schedule";
import {
  resolveSyncConflict,
  getConflictPreview,
  synchronizeData,
} from "../src/services/storage/sync";
import type { OutboxOperation } from "../src/core/types";

function queued(): OutboxOperation {
  return {
    id: uuid(),
    entity: "journey_notes",
    entityId: uuid(),
    kind: "upsert",
    payload: {},
    baseVersion: 1,
    attempts: 0,
    nextAttemptAt: "2026-01-01T00:00:00Z",
    status: "pending",
  };
}
const now = new Date("2026-11-29T00:00:00Z");
describe("offline sync queue protocol", () => {
  it("adopts acknowledged server versions after compaction and ignores older paged snapshots", async () => {
    const data = emptyData();
    const note = {
      id: uuid(),
      journeyId: uuid(),
      text: "Compacted latest note",
      kind: "note" as const,
      excludeFromAI: true,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      version: 8,
    };
    data.notes = [note];
    const operation = {
      ...queued(),
      entityId: note.id,
      baseVersion: 5,
      payload: note,
    };
    data.outbox = [operation];
    const record = {
      id: note.id,
      owner_id: data.ownerId,
      version: 6,
      updated_at: now.toISOString(),
      data: note,
    };
    const result = await synchronizeData(
      data,
      async () => ({
        results: [{ id: operation.id, status: "applied", record }],
        changes: [
          {
            entity: "journey_notes",
            record: {
              ...record,
              version: 4,
              data: { ...note, text: "Old paged snapshot" },
            },
          },
        ],
        cursor: "6",
      }),
      now,
    );
    expect(result.data.notes[0]?.text).toBe("Compacted latest note");
    expect(result.data.notes[0]?.version).toBe(6);
    expect(result.data.outbox).toHaveLength(0);
  });
  it("previews and preserves latest offline note edits when an older operation conflicts", () => {
    const data = emptyData();
    const id = uuid();
    const note = {
      id,
      journeyId: uuid(),
      text: "Latest local edit",
      kind: "note" as const,
      excludeFromAI: true,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      version: 8,
    };
    data.notes = [note];
    const first = {
      ...queued(),
      entityId: id,
      status: "conflict" as const,
      payload: { ...note, text: "Old local edit", version: 2 },
      serverRecord: {
        id,
        owner_id: data.ownerId,
        version: 5,
        updated_at: now.toISOString(),
        data: { ...note, text: "Server five", version: 5 },
      },
    };
    const second = {
      ...queued(),
      entityId: id,
      status: "conflict" as const,
      payload: { ...note, text: "Intermediate local edit", version: 3 },
      serverRecord: {
        id,
        owner_id: data.ownerId,
        version: 7,
        updated_at: now.toISOString(),
        data: { ...note, text: "Server seven", version: 7 },
      },
    };
    const last = { ...queued(), entityId: id, payload: note };
    data.outbox = [first, second, last];
    const preview = getConflictPreview(data, first.id);
    expect((preview.local as { text: string }).text).toBe("Latest local edit");
    expect(preview.serverVersion).toBe(7);
    const local = resolveSyncConflict(data, first.id, "local");
    expect(local.outbox).toHaveLength(1);
    expect((local.outbox[0]?.payload as { text: string }).text).toBe(
      "Latest local edit",
    );
    expect(local.outbox[0]?.baseVersion).toBe(7);
    expect([first.id, second.id, last.id]).not.toContain(local.outbox[0]?.id);
    expect((data.outbox[0]?.payload as { text: string }).text).toBe(
      "Old local edit",
    );
    const server = resolveSyncConflict(data, first.id, "server");
    expect(server.notes[0]?.text).toBe("Server seven");
    expect(server.notes[0]?.version).toBe(7);
    expect(server.outbox).toHaveLength(0);
  });
  it("does not submit later versions while an earlier version is conflicted or backing off", async () => {
    const data = emptyData();
    const first = { ...queued(), status: "conflict" as const };
    const second = { ...queued(), entityId: first.entityId, baseVersion: 2 };
    data.outbox = [first, second];
    await synchronizeData(
      data,
      async (request) => {
        expect(request.operations).toHaveLength(0);
        return { results: [], changes: [], cursor: "0" };
      },
      now,
    );
    first.status = "conflict";
    data.outbox = [
      { ...first, status: "pending", nextAttemptAt: "2027-01-01T00:00:00Z" },
      second,
    ];
    await synchronizeData(
      data,
      async (request) => {
        expect(request.operations).toHaveLength(0);
        return { results: [], changes: [], cursor: "0" };
      },
      now,
    );
  });
  it("does not let an older tombstone erase a supplemented newer parent", async () => {
    const data = emptyData();
    const journey = createJourney(
      {
        title: "Read books",
        description: "",
        category: "reading",
        startDate: "2026-11-01",
        targetDate: "2027-01-01",
        currentValue: 0,
        targetValue: 10,
        unit: "books",
        measurement: "quantity",
        difficulty: "balanced",
        sessionMinutes: 20,
        schedule: defaultSchedule("UTC"),
      },
      data.ownerId,
    );
    const base = {
      id: journey.id,
      owner_id: data.ownerId,
      updated_at: now.toISOString(),
      data: journey,
    };
    const result = await synchronizeData(
      data,
      async () => ({
        results: [],
        changes: [
          { entity: "journeys", record: { ...base, version: 3 } },
          {
            entity: "journeys",
            record: { ...base, version: 2, deleted_at: now.toISOString() },
          },
          { entity: "journeys", record: { ...base, version: 1 } },
        ],
        cursor: "3",
      }),
      now,
    );
    expect(result.data.journeys[0]?.version).toBe(3);
  });
  it("accepts actual PostgreSQL offset timestamps on remote records", async () => {
    const data = emptyData();
    const journey = createJourney(
      {
        title: "Read books",
        description: "",
        category: "reading",
        startDate: "2026-11-01",
        targetDate: "2027-01-01",
        currentValue: 0,
        targetValue: 10,
        unit: "books",
        measurement: "quantity",
        difficulty: "balanced",
        sessionMinutes: 20,
        schedule: defaultSchedule("UTC"),
      },
      data.ownerId,
    );
    const result = await synchronizeData(
      data,
      async () => ({
        results: [],
        changes: [
          {
            entity: "journeys",
            record: {
              id: journey.id,
              owner_id: data.ownerId,
              version: 1,
              updated_at: "2026-11-29T07:30:00.123456+00:00",
              data: journey,
            },
          },
        ],
        cursor: "1",
      }),
      now,
    );
    expect(result.status).toBe("Synced");
    expect(result.data.journeys[0]?.updatedAt).toBe(
      "2026-11-29T07:30:00.123456+00:00",
    );
  });
  it("retains failed operations with bounded exponential backoff", async () => {
    const data = emptyData();
    data.outbox = [queued()];
    const result = await synchronizeData(
      data,
      async () => {
        throw new Error("Offline");
      },
      now,
    );
    expect(result.data.outbox[0]!.attempts).toBe(1);
    expect(result.data.outbox[0]!.nextAttemptAt).toBe(
      "2026-11-29T00:00:02.000Z",
    );
    expect(data.outbox[0]!.attempts).toBe(0);
    expect(result.status).toBe("Sync needs attention");
  });
  it("removes applied and duplicate operations without double-counting work", async () => {
    const data = emptyData();
    const a = queued(),
      b = queued();
    data.outbox = [a, b];
    const result = await synchronizeData(
      data,
      async (request) => {
        expect(request.operations).toHaveLength(2);
        return {
          results: [
            { id: a.id, status: "applied" },
            { id: b.id, status: "duplicate" },
          ],
          changes: [],
          cursor: "4",
        };
      },
      now,
    );
    expect(result.data.outbox).toHaveLength(0);
    expect(result.data.syncCursor).toBe("4");
    expect(result.status).toBe("Synced");
  });
  it("keeps conflicts pending until the user makes an explicit decision", async () => {
    const data = emptyData();
    const op = queued();
    data.outbox = [op];
    const record = {
      id: op.entityId,
      owner_id: data.ownerId,
      version: 2,
      updated_at: now.toISOString(),
      data: {},
    };
    const result = await synchronizeData(
      data,
      async () => ({
        results: [{ id: op.id, status: "conflict", record }],
        changes: [],
        cursor: "2",
      }),
      now,
    );
    expect(result.data.outbox[0]!.status).toBe("conflict");
    expect(result.status).toBe("Sync needs attention");
    const resolved = resolveSyncConflict(result.data, op.id, "local");
    expect(resolved.outbox[0]!.baseVersion).toBe(2);
    expect(resolved.outbox[0]!.id).not.toBe(op.id);
    expect(resolved.outbox[0]!.status).toBe("pending");
  });
  it("rejects other-user records without advancing the pull cursor", async () => {
    const data = emptyData();
    data.outbox = [queued()];
    const result = await synchronizeData(
      data,
      async () => ({
        results: [],
        changes: [
          {
            entity: "journey_notes",
            record: {
              id: uuid(),
              owner_id: uuid(),
              version: 1,
              updated_at: now.toISOString(),
              data: {},
            },
          },
        ],
        cursor: "99",
      }),
      now,
    );
    expect(result.status).toBe("Sync needs attention");
    expect(result.data.syncCursor).toBeUndefined();
    expect(result.data.notes).toHaveLength(0);
  });
  it("keeps requests waiting for retry time and still pulls other-device data", async () => {
    const data = emptyData();
    data.outbox = [{ ...queued(), nextAttemptAt: "2027-01-01T00:00:00Z" }];
    await synchronizeData(
      data,
      async (request) => {
        expect(request.operations).toEqual([]);
        return { results: [], changes: [], cursor: "0" };
      },
      now,
    );
  });
  it("does not allow rewriting immutable progress history on conflict", () => {
    const data = emptyData();
    const op = {
      ...queued(),
      entity: "progress_entries" as const,
      status: "conflict" as const,
    };
    op.serverRecord = {
      id: op.entityId,
      owner_id: data.ownerId,
      version: 1,
      updated_at: now.toISOString(),
      data: {},
    };
    data.outbox = [op];
    expect(() => resolveSyncConflict(data, op.id, "local")).toThrow(
      "append-only",
    );
  });
});
