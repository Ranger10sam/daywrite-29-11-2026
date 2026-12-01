import { create } from "zustand";
import {
  applyProposal,
  undoProposal,
  validateCompanion,
  nodeComplete,
} from "../core/companion";
import {
  emptyCompanion,
  type Proposal,
  type Companion,
} from "../core/companion-schema";
import {
  analytics,
  canCreateJourney,
  canEditJourney,
  createJourney as makeJourney,
  emptyData,
  hasPro,
  mockPlan,
  plannedSessionQuantity,
  recalculateJourney,
  refreshMissions,
  rescueOptions,
  uuid,
} from "../core/engine";
import { exportBackup, mergeBackup, previewImport } from "../core/backup";
import {
  DateSchema,
  JourneySchema,
  NoteSchema,
  PlanSchema,
  PreferencesSchema,
} from "../core/schema";
import { isScheduled, localDate, stableOccurrenceId } from "../core/schedule";
import type {
  DaywriteData,
  Entitlement,
  Journey,
  JourneyInput,
  Mission,
  Note,
  OutboxOperation,
  Preferences,
  RescueKind,
} from "../core/types";
import type { Plan } from "../core/schema";
import {
  deleteData,
  loadData,
  saveData,
} from "../services/storage/persistence";

type SyncStatus =
  "Saved on device" | "Syncing" | "Synced" | "Sync needs attention";
interface DaywriteStore {
  confirmProposal: (proposal: Proposal) => Promise<void>;
  undoProposal: (id: string) => Promise<void>;
  replaceCompanionSync: (
    companion: Companion,
    ownerId: string,
    expectedRevision: number,
  ) => Promise<void>;
  ready: boolean;
  error: string | null;
  data: DaywriteData;
  entitlement: Entitlement;
  syncStatus: SyncStatus;
  initialize: (ownerId?: string) => Promise<void>;
  switchOwner: (ownerId?: string) => Promise<void>;
  setEntitlement: (entitlement: Entitlement, ownerId: string | null) => void;
  clearError: () => void;
  createJourney: (input: JourneyInput, plan?: Plan) => Promise<Journey>;
  updateJourney: (
    id: string,
    patch: Partial<
      Omit<
        Journey,
        | "id"
        | "ownerId"
        | "initialValue"
        | "currentValue"
        | "createdAt"
        | "version"
      >
    >,
  ) => Promise<void>;
  completeMission: (
    id: string,
    value?: number,
    minutes?: number,
    reflection?: string,
  ) => Promise<void>;
  partialMission: (
    id: string,
    value: number,
    minutes?: number,
    reflection?: string,
  ) => Promise<void>;
  startMission: (id: string) => Promise<void>;
  pauseMission: (id: string, minutes?: number) => Promise<void>;
  skipMission: (id: string, reason?: string) => Promise<void>;
  rescheduleMission: (
    id: string,
    date: string,
    reason?: string,
  ) => Promise<void>;
  logProgress: (
    journeyId: string,
    value: number,
    minutes?: number,
    date?: string,
    reason?: string,
    operationId?: string,
  ) => Promise<void>;
  addNote: (
    journeyId: string,
    text: string,
    kind?: Note["kind"],
    mood?: Note["mood"],
  ) => Promise<Note>;
  updateNote: (
    id: string,
    patch: Partial<Pick<Note, "text" | "kind" | "mood" | "excludeFromAI">>,
  ) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
  acceptRescue: (journeyId: string, kind: RescueKind) => Promise<void>;
  revertRevision: (revisionId: string) => Promise<void>;
  refresh: () => Promise<void>;
  ensureMissionsForDate: (date: string) => Promise<void>;
  exportBackup: () => string;
  previewImport: typeof previewImport;
  importBackup: (text: string) => Promise<void>;
  replaceSyncedData: (
    data: DaywriteData,
    status: SyncStatus,
    expectedUpdatedAt?: string,
  ) => Promise<void>;
  deleteLocalAccount: () => Promise<void>;
  getAnalytics: () => ReturnType<typeof analytics>;
}

const none: Entitlement = {
  pro: false,
  expiresAt: null,
  source: "none",
  verifiedAt: null,
};
let serial: Promise<unknown> = Promise.resolve();
function queued<T>(action: () => Promise<T>): Promise<T> {
  const next = serial.then(action);
  serial = next.catch(() => undefined);
  return next;
}
function queueChanges(before: DaywriteData, next: DaywriteData): DaywriteData {
  const outbox = [...next.outbox];
  const collections = [
    ["journeys", before.journeys, next.journeys],
    ["mission_occurrences", before.missions, next.missions],
    ["progress_entries", before.progressEntries, next.progressEntries],
    ["journey_notes", before.notes, next.notes],
    ["plan_revisions", before.revisions, next.revisions],
  ] as const;
  function push(
    entity: OutboxOperation["entity"],
    entityId: string,
    payload: unknown,
    baseVersion: number,
    kind: "upsert" | "delete" = "upsert",
  ) {
    const operation: OutboxOperation = {
      id: uuid(),
      entity,
      entityId,
      payload,
      baseVersion,
      kind,
      attempts: 0,
      nextAttemptAt: new Date().toISOString(),
      status: "pending",
    };
    const group = outbox.filter(
      (o) => o.entity === entity && o.entityId === entityId,
    );
    if (
      entity === "journeys" &&
      kind === "upsert" &&
      ["archived", "paused"].includes((payload as Journey).status) &&
      group[0]?.baseVersion === 0 &&
      group.every((o) => o.kind === "upsert" && o.status === "pending")
    ) {
      const firstIndex = outbox.findIndex(
        (o) => o.entity === entity && o.entityId === entityId,
      );
      for (let index = outbox.length - 1; index >= 0; index--)
        if (
          outbox[index]!.entity === entity &&
          outbox[index]!.entityId === entityId
        )
          outbox.splice(index, 1);
      outbox.splice(firstIndex, 0, { ...operation, baseVersion: 0 });
    } else outbox.push(operation);
  }
  for (const [entity, previous, current] of collections) {
    const old = new Map<string, { id: string; version?: number }>(
      previous.map((row) => [row.id, row]),
    );
    for (const row of current) {
      const prior = old.get(row.id);
      if (!prior || JSON.stringify(prior) !== JSON.stringify(row))
        push(entity, row.id, row, prior?.version ?? (prior ? 1 : 0));
    }
    const ids = new Set(current.map((row) => row.id));
    for (const prior of previous)
      if (!ids.has(prior.id))
        push(
          entity,
          prior.id,
          {},
          "version" in prior ? prior.version : 1,
          "delete",
        );
  }
  if (JSON.stringify(before.preferences) !== JSON.stringify(next.preferences)) {
    const baseVersion = before.preferencesVersion ?? 0;
    push("user_preferences", next.ownerId, next.preferences, baseVersion);
    next.preferencesVersion = baseVersion + 1;
  }
  return {
    ...next,
    outbox,
    updatedAt: new Date(
      Math.max(Date.now(), Date.parse(before.updatedAt) + 1),
    ).toISOString(),
  };
}

export const useDaywriteStore = create<DaywriteStore>((set, get) => {
  async function mutate<T>(
    operation: (data: DaywriteData) => { data: DaywriteData; result: T },
  ): Promise<T> {
    return queued(async () => {
      try {
        if (!get().ready) throw new Error("Your local data is still loading.");
        const before = get().data;
        const outcome = operation(structuredCloneSafe(before));
        const next = queueChanges(before, outcome.data);
        await saveData(next);
        set({
          data: next,
          error: null,
          syncStatus: next.outbox.some((o) => o.status === "conflict")
            ? "Sync needs attention"
            : "Saved on device",
        });
        return outcome.result;
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    });
  }
  function editable(data: DaywriteData, id: string): Journey {
    const journey = data.journeys.find((j) => j.id === id);
    if (!journey) throw new Error("This journey no longer exists.");
    if (
      !canEditJourney(
        journey,
        data.journeys,
        data.preferences,
        get().entitlement,
      )
    )
      throw new Error(
        "Choose up to four active journeys in Profile to edit on Free. All your progress is kept.",
      );
    return journey;
  }
  function missionFor(data: DaywriteData, id: string): Mission {
    const mission = data.missions.find((m) => m.id === id);
    if (!mission) throw new Error("This mission no longer exists.");
    editable(data, mission.journeyId);
    return mission;
  }
  async function initialize(ownerId?: string) {
    await queued(async () => {
      set({ ready: false, error: null, entitlement: none });
      try {
        const loaded = await loadData(ownerId);
        const original = {
          ...loaded,
          schemaVersion: 2 as const,
          companion: loaded.companion ?? emptyCompanion(),
        };
        validateCompanion(original.companion);
        const data = queueChanges(original, refreshMissions(original));
        await saveData(data);
        set({ data, ready: true, syncStatus: "Saved on device" });
      } catch (error) {
        set({ error: errorMessage(error), ready: false });
        throw error;
      }
    });
  }
  async function recordMission(
    id: string,
    value: number | undefined,
    minutes: number | undefined,
    reflection: string,
    status: "completed" | "partial",
  ) {
    await mutate((data) => {
      const mission = missionFor(data, id);
      if (mission.status === "rescheduled")
        throw new Error("Open the rescheduled session to record progress.");
      if (mission.status === "completed") return { data, result: undefined };
      const actualValue = value ?? mission.quantity;
      const actualMinutes = minutes ?? mission.minutes;
      if (
        !Number.isFinite(actualValue) ||
        actualValue < 0 ||
        actualValue > 1e9 ||
        !Number.isFinite(actualMinutes) ||
        actualMinutes < 0 ||
        actualMinutes > 1440
      )
        throw new Error("Enter valid progress and duration.");
      const now = new Date().toISOString();
      const delta = actualValue - mission.actualValue;
      const minutesDelta = Math.max(0, actualMinutes - mission.actualMinutes);
      if (delta !== 0 || minutesDelta > 0)
        data.progressEntries.push({
          id: uuid(),
          journeyId: mission.journeyId,
          missionId: mission.id,
          value: delta,
          minutes: minutesDelta,
          date: mission.date,
          createdAt: now,
          reason:
            status === "completed" ? "Mission completed" : "Partial progress",
        });
      Object.assign(mission, {
        status,
        actualValue,
        actualMinutes,
        reflection: reflection.slice(0, 3000),
        updatedAt: now,
        version: mission.version + 1,
      });
      data.journeys = data.journeys.map((j) =>
        j.id === mission.journeyId
          ? {
              ...recalculateJourney(j, data.progressEntries, data.missions),
              updatedAt: now,
              version: j.version + 1,
            }
          : j,
      );
      return { data: refreshMissions(data), result: undefined };
    });
  }
  return {
    ready: false,
    confirmProposal: (proposal) =>
      mutate((data) => {
        const companion = applyProposal(
          data.companion ?? emptyCompanion(),
          proposal,
          data.ownerId,
          localDate(new Date(), data.preferences.timezone),
        );
        const prior = new Set((data.companion?.nodes ?? []).map((n) => n.id));
        const roots = companion.nodes.filter(
          (n) => !n.parentId && !n.paused && !nodeComplete(companion, n.id),
        );
        if (
          !hasPro(get().entitlement) &&
          roots.some((n) => !prior.has(n.id)) &&
          roots.length +
            data.journeys.filter((j) => j.status === "active").length >
            4
        )
          throw new Error(
            "Free includes four active journeys or standalone goals. Pause a roadmap or explore Pro; existing progress is kept.",
          );
        return { data: { ...data, companion }, result: undefined };
      }),
    undoProposal: (id) =>
      mutate((data) => ({
        data: {
          ...data,
          companion: undoProposal(data.companion ?? emptyCompanion(), id),
        },
        result: undefined,
      })),
    replaceCompanionSync: (companion, ownerId, expectedRevision) =>
      mutate((data) => {
        if (
          data.ownerId !== ownerId ||
          (data.companion?.revision ?? 0) !== expectedRevision
        )
          throw new Error(
            "Your account or roadmap changed during sync. Retry with the current version.",
          );
        return { data: { ...data, companion }, result: undefined };
      }),
    error: null,
    data: emptyData(),
    entitlement: none,
    syncStatus: "Saved on device",
    initialize,
    switchOwner: initialize,
    setEntitlement: (entitlement, ownerId) => {
      if (get().ready && ownerId === get().data.ownerId) set({ entitlement });
    },
    clearError: () => set({ error: null }),
    createJourney: (input, remotePlan) =>
      mutate((data) => {
        const journey = makeJourney(input, data.ownerId);
        if (
          journey.status === "active" &&
          !canCreateJourney(data.journeys, get().entitlement)
        )
          throw new Error(
            "Free includes four active journeys. Archive or complete a journey, or explore Pro.",
          );
        const plan = remotePlan
          ? PlanSchema.parse(remotePlan)
          : mockPlan(journey);
        if (
          plan.milestones.some(
            (m, i) =>
              m.targetValue > journey.targetValue ||
              (i > 0 && m.targetValue <= plan.milestones[i - 1]!.targetValue),
          ) ||
          plan.milestones.at(-1)?.targetValue !== journey.targetValue ||
          new Set(plan.missions.map((m) => m.date)).size !==
            plan.missions.length ||
          plan.missions.some(
            (m) =>
              m.unit !== journey.unit ||
              !isScheduled(
                m.date,
                journey.startDate,
                journey.targetDate,
                journey.schedule,
              ) ||
              m.quantity > journey.targetValue - journey.currentValue,
          )
        )
          throw new Error(
            "The plan does not match your goal measurements or dates.",
          );
        journey.milestones = plan.milestones.map((m, i) => ({
          ...m,
          id: stableOccurrenceId(journey.id, `milestone-${i}`),
          completed: journey.currentValue >= m.targetValue,
        }));
        data.journeys.push(journey);
        data.missions.push(
          ...plan.missions.map((m) => ({
            ...m,
            journeyId: journey.id,
            id: stableOccurrenceId(journey.id, m.date),
          })),
        );
        data.preferences.onboarded = true;
        return { data, result: journey };
      }),
    updateJourney: (id, patch) =>
      mutate((data) => {
        const journey =
          patch.status && ["archived", "paused"].includes(patch.status)
            ? data.journeys.find((j) => j.id === id)
            : editable(data, id);
        if (!journey) throw new Error("This journey no longer exists.");
        if (
          patch.status === "active" &&
          journey.status !== "active" &&
          !canCreateJourney(data.journeys, get().entitlement)
        )
          throw new Error(
            "Free includes four active journeys. Choose a journey to archive first.",
          );
        const next = JourneySchema.parse({
          ...journey,
          ...patch,
          id: journey.id,
          ownerId: journey.ownerId,
          initialValue: journey.initialValue,
          currentValue: journey.currentValue,
          createdAt: journey.createdAt,
          updatedAt: new Date().toISOString(),
          version: journey.version + 1,
        });
        data.revisions.push({
          id: uuid(),
          journeyId: id,
          kind: "edit",
          before: journey,
          after: next,
          createdAt: new Date().toISOString(),
        });
        data.journeys = data.journeys.map((j) => (j.id === id ? next : j));
        if (
          patch.schedule ||
          patch.sessionMinutes ||
          patch.sessionQuantity !== undefined ||
          patch.status ||
          patch.targetDate
        )
          retireFutureMissions(data, id);
        return { data: refreshMissions(data), result: undefined };
      }),
    completeMission: (id, value, minutes, reflection = "") =>
      recordMission(id, value, minutes, reflection, "completed"),
    partialMission: (id, value, minutes, reflection = "") =>
      recordMission(id, value, minutes, reflection, "partial"),
    startMission: (id) =>
      mutate((data) => {
        const mission = missionFor(data, id);
        if (mission.status === "scheduled" || mission.status === "partial") {
          mission.status = "in_progress";
          mission.updatedAt = new Date().toISOString();
          mission.version++;
        }
        return { data, result: undefined };
      }),
    pauseMission: (id, minutes = 0) =>
      mutate((data) => {
        const mission = missionFor(data, id);
        if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440)
          throw new Error("Enter a valid session duration.");
        if (mission.status === "in_progress") {
          const now = new Date().toISOString();
          const elapsed = Math.min(1440 - mission.actualMinutes, minutes);
          mission.status =
            mission.actualValue > 0 || elapsed > 0 ? "partial" : "scheduled";
          mission.actualMinutes += elapsed;
          mission.updatedAt = now;
          mission.version++;
          if (elapsed > 0)
            data.progressEntries.push({
              id: uuid(),
              journeyId: mission.journeyId,
              missionId: mission.id,
              value: 0,
              minutes: elapsed,
              date: mission.date,
              createdAt: now,
              reason: "Session time recorded on pause",
            });
        }
        return { data, result: undefined };
      }),
    skipMission: (id, reason = "") =>
      mutate((data) => {
        const mission = missionFor(data, id);
        if (mission.status === "completed" || mission.status === "rescheduled")
          throw new Error("Completed or moved sessions cannot be skipped.");
        mission.status = "skipped";
        mission.reflection = reason.slice(0, 3000);
        mission.updatedAt = new Date().toISOString();
        mission.version++;
        return { data, result: undefined };
      }),
    rescheduleMission: (id, date, reason = "") =>
      mutate((data) => {
        DateSchema.parse(date);
        const mission = missionFor(data, id);
        if (mission.status === "completed" || mission.status === "rescheduled")
          throw new Error(
            "Completed or already moved sessions cannot be rescheduled.",
          );
        if (date === mission.date) throw new Error("Choose a different date.");
        if (
          data.missions.some(
            (m) =>
              m.id !== mission.id &&
              m.journeyId === mission.journeyId &&
              m.date === date &&
              m.status !== "rescheduled",
          )
        )
          throw new Error("This journey already has a session on that day.");
        const now = new Date().toISOString();
        mission.moveHistory = [
          ...(mission.moveHistory ?? []),
          {
            id: uuid(),
            from: mission.date,
            to: date,
            reason: reason.slice(0, 3000),
            createdAt: now,
          },
        ];
        mission.date = date;
        mission.status =
          mission.actualValue > 0 || mission.actualMinutes > 0
            ? "partial"
            : "scheduled";
        mission.reflection =
          `${mission.reflection}${mission.reflection ? "\n" : ""}Moved to ${date}. ${reason}`.slice(
            0,
            3000,
          );
        mission.updatedAt = now;
        mission.version++;
        return { data, result: undefined };
      }),
    logProgress: (
      journeyId,
      value,
      minutes = 0,
      date,
      reason = "Progress logged",
      operationId,
    ) =>
      mutate((data) => {
        const journey = editable(data, journeyId);
        if (
          !Number.isFinite(value) ||
          value <= 0 ||
          value > 1e9 ||
          !Number.isFinite(minutes) ||
          minutes < 0 ||
          minutes > 1440
        )
          throw new Error(
            "Enter a positive progress amount and valid duration.",
          );
        const entryDate = DateSchema.parse(
          date ?? localDate(new Date(), data.preferences.timezone),
        );
        const id = operationId ?? uuid();
        if (data.progressEntries.some((e) => e.id === id))
          return { data, result: undefined };
        const now = new Date().toISOString();
        data.progressEntries.push({
          id,
          journeyId,
          value,
          minutes,
          date: entryDate,
          reason: reason.slice(0, 500),
          createdAt: now,
        });
        data.journeys = data.journeys.map((j) =>
          j.id === journey.id
            ? {
                ...recalculateJourney(j, data.progressEntries, data.missions),
                updatedAt: now,
                version: j.version + 1,
              }
            : j,
        );
        return { data: refreshMissions(data), result: undefined };
      }),
    addNote: (journeyId, text, kind = "note", mood) =>
      mutate((data) => {
        editable(data, journeyId);
        const now = new Date().toISOString();
        const note = NoteSchema.parse({
          id: uuid(),
          journeyId,
          text,
          kind,
          mood,
          excludeFromAI: true,
          createdAt: now,
          updatedAt: now,
          version: 1,
        });
        data.notes.push(note);
        return { data, result: note };
      }),
    updateNote: (id, patch) =>
      mutate((data) => {
        const note = data.notes.find((n) => n.id === id);
        if (!note) throw new Error("Note not found.");
        editable(data, note.journeyId);
        Object.assign(
          note,
          NoteSchema.parse({
            ...note,
            ...patch,
            updatedAt: new Date().toISOString(),
            version: note.version + 1,
          }),
        );
        return { data, result: undefined };
      }),
    deleteNote: (id) =>
      mutate((data) => {
        const note = data.notes.find((n) => n.id === id);
        if (note) editable(data, note.journeyId);
        data.notes = data.notes.filter((n) => n.id !== id);
        return { data, result: undefined };
      }),
    updatePreferences: (patch) =>
      mutate((data) => {
        if (patch.theme && !["mint", "sage", "midnight"].includes(patch.theme) && !hasPro(get().entitlement))
          throw new Error("This theme is included with verified Pro access.");
        data.preferences = PreferencesSchema.parse({
          ...data.preferences,
          ...patch,
        });
        return { data, result: undefined };
      }),
    acceptRescue: (journeyId, kind) =>
      mutate((data) => {
        const before = editable(data, journeyId);
        const option = rescueOptions(
          before,
          localDate(new Date(), data.preferences.timezone),
          data.missions,
        ).find((o) => o.kind === kind);
        if (!option || !option.feasible)
          throw new Error(
            "This recovery option is not feasible for the current schedule.",
          );
        const after = JourneySchema.parse({
          ...before,
          ...option.patch,
          updatedAt: new Date().toISOString(),
          version: before.version + 1,
        });
        data.revisions.push({
          id: uuid(),
          journeyId,
          kind,
          before,
          after,
          createdAt: new Date().toISOString(),
        });
        data.journeys = data.journeys.map((j) =>
          j.id === journeyId ? after : j,
        );
        retireFutureMissions(data, journeyId);
        return { data: refreshMissions(data), result: undefined };
      }),
    revertRevision: (revisionId) =>
      mutate((data) => {
        const revision = data.revisions.find((r) => r.id === revisionId);
        if (
          !revision ||
          data.revisions.some((r) => r.kind === `revert:${revisionId}`)
        )
          throw new Error(
            "This change was already reverted or no longer exists.",
          );
        const current = editable(data, revision.journeyId);
        if (current.version !== revision.after.version)
          throw new Error(
            "This journey changed after that plan. Review and edit its current settings to preserve newer work.",
          );
        const restored = {
          ...revision.before,
          currentValue: current.currentValue,
          milestones: current.milestones,
          version: current.version + 1,
          updatedAt: new Date().toISOString(),
        };
        if (
          restored.status === "active" &&
          current.status !== "active" &&
          !canCreateJourney(data.journeys, get().entitlement)
        )
          throw new Error(
            "Archiving another journey first will make room to restore this active journey on Free.",
          );
        data.journeys = data.journeys.map((j) =>
          j.id === current.id ? restored : j,
        );
        data.revisions.push({
          id: uuid(),
          journeyId: current.id,
          kind: `revert:${revisionId}`,
          before: current,
          after: restored,
          createdAt: new Date().toISOString(),
        });
        retireFutureMissions(data, current.id);
        return { data: refreshMissions(data), result: undefined };
      }),
    refresh: () =>
      mutate((data) => ({ data: refreshMissions(data), result: undefined })),
    ensureMissionsForDate: (date) =>
      mutate((data) => {
        DateSchema.parse(date);
        const generated = refreshMissions(data, date);
        const prior = new Set(data.missions.map((m) => m.id));
        return {
          data: {
            ...generated,
            missions: generated.missions.filter(
              (m) => prior.has(m.id) || m.date === date,
            ),
          },
          result: undefined,
        };
      }),
    exportBackup: () => exportBackup(get().data),
    previewImport,
    importBackup: (text) =>
      mutate((data) => ({ data: mergeBackup(data, text), result: undefined })),
    replaceSyncedData: (data, syncStatus, expectedUpdatedAt) =>
      queued(async () => {
        if (data.ownerId !== get().data.ownerId)
          throw new Error("Sync account changed.");
        if (expectedUpdatedAt && expectedUpdatedAt !== get().data.updatedAt)
          throw new Error(
            "Local data changed during sync. Please sync again; pending changes are preserved.",
          );
        await saveData(data);
        set({ data, syncStatus });
      }),
    deleteLocalAccount: () =>
      queued(async () => {
        const ownerId = get().data.ownerId;
        await deleteData(ownerId);
        const fresh = { ...emptyData(), ownerId };
        await saveData(fresh);
        set({
          data: fresh,
          entitlement: none,
          ready: true,
          syncStatus: "Saved on device",
        });
      }),
    getAnalytics: () => analytics(get().data),
  };
});

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Your saved data has been preserved.";
}
function retireFutureMissions(data: DaywriteData, journeyId: string) {
  const today = localDate(new Date(), data.preferences.timezone);
  const journey = data.journeys.find((j) => j.id === journeyId)!;
  for (const mission of data.missions.filter(
    (m) =>
      m.journeyId === journeyId && m.date >= today && m.status === "scheduled",
  )) {
    if (
      journey.status !== "active" ||
      (!mission.moveHistory?.length &&
        !isScheduled(
          mission.date,
          journey.startDate,
          journey.targetDate,
          journey.schedule,
        ))
    ) {
      mission.status = "rescheduled";
      mission.retiredBySchedule = true;
    } else {
      mission.minutes = journey.sessionMinutes;
      mission.quantity = plannedSessionQuantity(journey);
      mission.scheduledTime = journey.schedule.time;
      mission.timezone = journey.schedule.timezone;
    }
    mission.updatedAt = new Date().toISOString();
    mission.version++;
  }
}
