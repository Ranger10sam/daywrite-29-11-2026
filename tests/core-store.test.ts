import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSchedule, localDate } from "../src/core/schedule";
import {
  createJourney as makeJourney,
  emptyData,
  uuid,
} from "../src/core/engine";
import { synchronizeData } from "../src/services/storage/sync";
import type { DaywriteData, JourneyInput } from "../src/core/types";
import { useDaywriteStore as store } from "../src/store/useDaywriteStore";
import {
  emptyCompanion,
  RoadmapNodeSchema,
} from "../src/core/companion-schema";
import { makeProposal } from "../src/core/companion-intake";

describe("companion atomic store boundary", () => {
  it("keeps a failed multi-record proposal invisible and retryable", async () => {
    const data = store.getState().data;
    const c = data.companion ?? emptyCompanion();
    const n = RoadmapNodeSchema.parse({
      id: uuid(),
      title: "Read a book",
      kind: "goal",
      metric: "position",
      unit: "pages",
      baseline: 0,
      target: 320,
    });
    const p = makeProposal(
      c,
      data.ownerId,
      [
        { type: "node", value: n },
        {
          type: "activity",
          value: {
            id: uuid(),
            date: localDate(),
            minutes: 10,
            note: "",
            contributions: [
              { nodeId: n.id, mode: "delta", value: 18, unit: "pages" },
            ],
            habitIds: [],
            voided: false,
          },
        },
      ],
      "Read 18 pages",
    );
    memory.failNext = true;
    await expect(store.getState().confirmProposal(p)).rejects.toThrow(
      "Disk full",
    );
    expect(store.getState().data.companion?.nodes ?? []).toHaveLength(0);
    await store.getState().confirmProposal(p);
    await store.getState().confirmProposal(p);
    expect(store.getState().data.companion?.activities).toHaveLength(1);
    await store.getState().initialize(data.ownerId);
    expect(store.getState().data.companion?.nodes[0]?.id).toBe(n.id);
  });
  it("rejects a delayed companion result after switching accounts", async () => {
    const prior = store.getState().data.ownerId;
    await store.getState().switchOwner(uuid());
    await expect(
      store.getState().replaceCompanionSync(emptyCompanion(), prior, 0),
    ).rejects.toThrow(/account/);
  });
});

const memory = vi.hoisted(() => ({
  rows: new Map<string, string>(),
  guest: "",
  failNext: false,
}));
vi.mock("../src/services/storage/persistence", () => ({
  loadData: async (owner?: string) => {
    const { emptyData: makeEmpty } = await import("../src/core/engine");
    const fresh = makeEmpty();
    const id = owner ?? (memory.guest ||= fresh.ownerId);
    return memory.rows.has(id)
      ? JSON.parse(memory.rows.get(id)!)
      : { ...fresh, ownerId: id };
  },
  saveData: async (data: DaywriteData) => {
    if (memory.failNext) {
      memory.failNext = false;
      throw new Error("Disk full");
    }
    memory.rows.set(data.ownerId, JSON.stringify(data));
  },
  deleteData: async (owner: string) => {
    memory.rows.delete(owner);
  },
}));
function input(): JourneyInput {
  const today = localDate();
  return {
    title: "Learn forty lessons",
    description: "",
    category: "learning",
    startDate: today,
    targetDate: `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`,
    currentValue: 0,
    targetValue: 40,
    unit: "lessons",
    measurement: "modules",
    difficulty: "balanced",
    sessionMinutes: 20,
    schedule: { ...defaultSchedule(), kind: "daily", restDays: [] },
  };
}
beforeEach(async () => {
  memory.rows.clear();
  memory.guest = "";
  memory.failNext = false;
  await store.getState().initialize();
});
describe("domain store integration (mocked platform persistence)", () => {
  it("ignores a delayed entitlement belonging to another account or an unauthenticated response", async () => {
    const owner = store.getState().data.ownerId;
    const pro = {
      pro: true,
      expiresAt: "2099-01-01T00:00:00.000Z",
      verifiedAt: new Date().toISOString(),
      source: "server" as const,
    };
    store.getState().setEntitlement(pro, uuid());
    expect(store.getState().entitlement.pro).toBe(false);
    store.getState().setEntitlement(pro, null);
    expect(store.getState().entitlement.pro).toBe(false);
    store.getState().setEntitlement(pro, owner);
    expect(store.getState().entitlement.pro).toBe(true);
    await store.getState().switchOwner(uuid());
    store.getState().setEntitlement(pro, owner);
    expect(store.getState().entitlement.pro).toBe(false);
  });
  it("coalesces a never-synced extra journey into its final archive intent before free-gated creation", async () => {
    const backup = emptyData();
    backup.journeys = Array.from({ length: 5 }, () =>
      makeJourney(input(), backup.ownerId),
    );
    await store.getState().importBackup(JSON.stringify(backup));
    const fifth = backup.journeys[4]!;
    const previous = store
      .getState()
      .data.outbox.find(
        (o) => o.entity === "journeys" && o.entityId === fifth.id,
      )!;
    await store.getState().updateJourney(fifth.id, { status: "archived" });
    const snapshot = store.getState().data;
    const group = snapshot.outbox.filter(
      (o) => o.entity === "journeys" && o.entityId === fifth.id,
    );
    expect(group).toHaveLength(1);
    expect(group[0]?.id).not.toBe(previous.id);
    expect(group[0]?.baseVersion).toBe(0);
    expect((group[0]?.payload as { status: string }).status).toBe("archived");
    let active = 0;
    const result = await synchronizeData(snapshot, async (request) => ({
      results: request.operations.map((operation) => {
        const payload = operation.payload as { status?: string };
        if (
          operation.entity === "journeys" &&
          payload.status === "active" &&
          ++active > 4
        )
          throw new Error("Free active quota");
        return {
          id: operation.id,
          status: "applied",
          record: {
            id: operation.recordId,
            owner_id: snapshot.ownerId,
            version: 1,
            updated_at: new Date().toISOString(),
            data: operation.payload,
          },
        };
      }),
      changes: [],
      cursor: "7",
    }));
    expect(result.status).toBe("Synced");
    expect(result.data.journeys.find((j) => j.id === fifth.id)?.status).toBe(
      "archived",
    );
    expect(result.data.journeys.find((j) => j.id === fifth.id)?.version).toBe(
      1,
    );
  });
  it("can explicitly restore a previous session workload after newer progress without losing that work", async () => {
    const journey = await store.getState().createJourney(input());
    const baseline = store.getState().data.missions[0]!.quantity;
    await store.getState().acceptRescue(journey.id, "lighter");
    const before = store.getState().data.revisions[0]!.before;
    await store.getState().logProgress(journey.id, 1);
    await store.getState().updateJourney(journey.id, {
      sessionQuantity: before.sessionQuantity,
      sessionMinutes: before.sessionMinutes,
    });
    expect(store.getState().data.journeys[0]?.currentValue).toBe(1);
    expect(store.getState().data.journeys[0]?.sessionQuantity).toBeUndefined();
    expect(
      store.getState().data.missions.find((m) => m.status === "scheduled")
        ?.quantity,
    ).toBeCloseTo(baseline);
  });
  it("updates actual upcoming mission workload after accepting a lighter plan", async () => {
    const journey = await store.getState().createJourney({
      ...input(),
      measurement: "distance",
      unit: "km",
    });
    const before = store.getState().data.missions[0]!.quantity;
    await store.getState().acceptRescue(journey.id, "lighter");
    expect(store.getState().data.journeys[0]?.sessionQuantity).toBeCloseTo(
      before * 0.75,
    );
    expect(
      store
        .getState()
        .data.missions.filter((m) => m.status === "scheduled")
        .every((m) => Math.abs(m.quantity - before * 0.75) < 1e-9),
    ).toBe(true);
    const revision = store.getState().data.revisions[0]!;
    await store.getState().revertRevision(revision.id);
    expect(
      store.getState().data.missions.find((m) => m.status === "scheduled")
        ?.quantity,
    ).toBeCloseTo(before);
  });
  it("keeps a moved partial session stable through pause, resume and refresh", async () => {
    const j = await store.getState().createJourney(input());
    const mission = store.getState().data.missions[0]!;
    await store.getState().partialMission(mission.id, 1, 5);
    await store
      .getState()
      .rescheduleMission(mission.id, j.targetDate, "Travel");
    await store.getState().updateJourney(j.id, { status: "paused" });
    await store.getState().updateJourney(j.id, { status: "active" });
    await store.getState().refresh();
    const kept = store
      .getState()
      .data.missions.find((m) => m.id === mission.id)!;
    expect(kept.date).toBe(j.targetDate);
    expect(kept.actualValue).toBe(1);
    expect(kept.moveHistory).toHaveLength(1);
    expect(store.getState().data.journeys[0]?.currentValue).toBe(1);
  });
  it("creates a validated plan and durable pending operations", async () => {
    const journey = await store.getState().createJourney(input());
    expect(journey.milestones).toHaveLength(4);
    expect(store.getState().data.missions).toHaveLength(7);
    expect(
      store.getState().data.outbox.some((o) => o.entity === "journeys"),
    ).toBe(true);
    expect(JSON.parse(memory.rows.get(journey.ownerId)!).journeys).toHaveLength(
      1,
    );
  });
  it("serializes concurrent writes so no progress is lost", async () => {
    const j = await store.getState().createJourney(input());
    await Promise.all([
      store.getState().logProgress(j.id, 1),
      store.getState().logProgress(j.id, 2),
      store.getState().logProgress(j.id, 3),
    ]);
    expect(store.getState().data.journeys[0]?.currentValue).toBe(6);
    expect(store.getState().data.progressEntries).toHaveLength(3);
  });
  it("completes the same mission idempotently", async () => {
    await store.getState().createJourney(input());
    const mission = store.getState().data.missions[0]!;
    await store.getState().completeMission(mission.id, 2);
    await store.getState().completeMission(mission.id, 2);
    expect(store.getState().data.progressEntries).toHaveLength(1);
    expect(store.getState().data.journeys[0]?.currentValue).toBe(2);
  });
  it("records partial progress then adds only the remaining completion amount", async () => {
    await store.getState().createJourney(input());
    const mission = store.getState().data.missions[0]!;
    await store.getState().partialMission(mission.id, 1, 10);
    await store.getState().completeMission(mission.id, 3, 20);
    expect(store.getState().data.journeys[0]?.currentValue).toBe(3);
    expect(
      store.getState().data.progressEntries.reduce((s, e) => s + e.minutes, 0),
    ).toBe(20);
  });
  it("deduplicates caller-supplied progress operation identities", async () => {
    const j = await store.getState().createJourney(input());
    const id = uuid();
    await store.getState().logProgress(j.id, 2, 0, undefined, undefined, id);
    await store.getState().logProgress(j.id, 2, 0, undefined, undefined, id);
    expect(store.getState().data.journeys[0]?.currentValue).toBe(2);
  });
  it("keeps state unchanged if persistence fails", async () => {
    const before = store.getState().data;
    memory.failNext = true;
    await expect(store.getState().createJourney(input())).rejects.toThrow(
      "Disk full",
    );
    expect(store.getState().data).toEqual(before);
    expect(store.getState().error).toBe("Disk full");
  });
  it("preserves history when a mission is moved", async () => {
    await store.getState().createJourney(input());
    const original = store.getState().data.missions[0]!;
    const destination = store.getState().data.journeys[0]!.targetDate;
    await store
      .getState()
      .rescheduleMission(original.id, destination, "Travel");
    const missions = store.getState().data.missions;
    expect(missions.find((m) => m.id === original.id)?.status).toBe(
      "scheduled",
    );
    expect(missions).toHaveLength(7);
    expect(
      missions.find((m) => m.id === original.id)?.moveHistory?.[0]?.from,
    ).toBe(original.date);
    expect(missions.find((m) => m.date === destination)?.originalDate).toBe(
      original.date,
    );
    await expect(
      store.getState().rescheduleMission(original.id, destination),
    ).rejects.toThrow("different date");
  });
  it("preserves progress while applying and reverting recovery", async () => {
    const j = await store.getState().createJourney(input());
    await store.getState().logProgress(j.id, 2);
    await store.getState().acceptRescue(j.id, "extend");
    const revision = store.getState().data.revisions[0]!;
    expect(store.getState().data.journeys[0]?.targetDate).not.toBe(
      j.targetDate,
    );
    await store.getState().revertRevision(revision.id);
    expect(store.getState().data.journeys[0]?.targetDate).toBe(j.targetDate);
    expect(store.getState().data.journeys[0]?.currentValue).toBe(2);
    expect(store.getState().data.revisions).toHaveLength(2);
  });
  it("blocks stale rescue undo after newer edits", async () => {
    const j = await store.getState().createJourney(input());
    await store.getState().acceptRescue(j.id, "extend");
    const revision = store.getState().data.revisions[0]!;
    await store.getState().logProgress(j.id, 1);
    await expect(store.getState().revertRevision(revision.id)).rejects.toThrow(
      "changed after",
    );
  });
  it("supports note CRUD and keeps notes excluded from AI by default", async () => {
    const j = await store.getState().createJourney(input());
    const note = await store
      .getState()
      .addNote(j.id, "I learned something", "win");
    expect(note.excludeFromAI).toBe(true);
    await store
      .getState()
      .updateNote(note.id, { text: "I learned two things" });
    expect(store.getState().data.notes[0]?.text).toBe("I learned two things");
    await store.getState().deleteNote(note.id);
    expect(store.getState().data.notes).toHaveLength(0);
  });
  it("enforces the free limit, allows free themes and blocks Pro palettes", async () => {
    for (let i = 0; i < 4; i++) await store.getState().createJourney(input());
    await expect(store.getState().createJourney(input())).rejects.toThrow(
      "four active",
    );
    for (const theme of ["midnight", "sage"] as const) {
      await store.getState().updatePreferences({ theme });
      expect(store.getState().data.preferences.theme).toBe(theme);
    }
    for (const theme of ["sunrise", "aurora"] as const) {
      await expect(store.getState().updatePreferences({ theme })).rejects.toThrow("verified Pro");
    }
  });
  it("isolates guest and authenticated owners and resets entitlements", async () => {
    const j = await store.getState().createJourney(input());
    const owner = uuid();
    await store.getState().switchOwner(owner);
    expect(store.getState().data.ownerId).toBe(owner);
    expect(store.getState().data.journeys).toHaveLength(0);
    await store.getState().switchOwner();
    expect(store.getState().data.journeys[0]?.id).toBe(j.id);
    expect(store.getState().entitlement.pro).toBe(false);
  });
  it("never overwrites edits made during a cloud request", async () => {
    const snapshot = JSON.parse(
      JSON.stringify(store.getState().data),
    ) as DaywriteData;
    await store.getState().createJourney(input());
    await expect(
      store
        .getState()
        .replaceSyncedData(snapshot, "Synced", snapshot.updatedAt),
    ).rejects.toThrow("changed during sync");
    expect(store.getState().data.journeys).toHaveLength(1);
  });
  it("does not restore entitlement from imported JSON", async () => {
    const data = emptyData();
    const text = JSON.stringify({
      ...JSON.parse(store.getState().exportBackup()),
      entitlement: { pro: true },
      ownerId: data.ownerId,
    });
    await store.getState().importBackup(text);
    expect(store.getState().entitlement.pro).toBe(false);
  });
  it("materializes a selected calendar day exactly once beyond the initial seven sessions", async () => {
    const j = await store.getState().createJourney(input());
    await store.getState().ensureMissionsForDate(j.targetDate);
    await store.getState().ensureMissionsForDate(j.targetDate);
    expect(
      store.getState().data.missions.filter((m) => m.date === j.targetDate),
    ).toHaveLength(1);
    expect(store.getState().data.missions).toHaveLength(8);
  });
  it("can restore a previously retired weekday when the schedule changes back", async () => {
    const j = await store.getState().createJourney(input());
    await store.getState().updateJourney(j.id, { status: "paused" });
    expect(
      store.getState().data.missions.every((m) => m.status === "rescheduled"),
    ).toBe(true);
    await store.getState().updateJourney(j.id, { status: "active" });
    expect(
      store.getState().data.missions.filter((m) => m.status === "scheduled"),
    ).toHaveLength(7);
  });
});
