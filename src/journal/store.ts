import { create } from "zustand";
import {
  readEntries,
  writeEntry,
  removeEntry,
  readSummaries,
  writeSummary,
} from "./repository";
import { journalDateAllowed, type Entry, type DaySummary } from "./model";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { hasPro } from "../core/engine";
import { localDate } from "../core/schedule";
import { normalizeTags } from "./tags";
import { SpaceSchema } from "./companionModel";
import { spacesFor } from "./companion";
type QueueWrite = (
  owner: string,
  id: string,
  date: string,
  page: Entry | null,
) => Promise<void>;
let queueWrite: QueueWrite = async () => {};
export function configureJournalCloudQueue(queue: QueueWrite) {
  queueWrite = queue;
}
export const useJournal = create<{
  owner: string | null;
  cloudError: string;
  entries: Entry[];
  summaries: DaySummary[];
  summaryError: string;
  reminderError: string;
  summarizing: string | null;
  saveSummary: (summary: DaySummary) => Promise<void>;
  error: string;
  load: (owner: string) => Promise<void>;
  save: (entry: Entry) => Promise<void>;
  remove: (owner: string, id: string) => Promise<void>;
  updateTags: (owner: string, id: string, tags: string[]) => Promise<void>;
  setSpaceActive: (owner: string, id: string, active: boolean) => Promise<void>;
}>((set, get) => ({
  owner: null,
  cloudError: "",
  entries: [],
  summaries: [],
  summaryError: "",
  reminderError: "",
  summarizing: null,
  error: "",
  // Metadata-only edit: original words, mood and completions cannot change here.
  async updateTags(owner, id, tags) {
    const app = useDaywriteStore.getState();
    if (app.data.ownerId !== owner) throw new Error("Your account changed.");
    const entry = get().entries.find((e) => e.id === id && e.ownerId === owner);
    if (
      !entry ||
      entry.date !== localDate(new Date(), app.data.preferences.timezone)
    )
      throw new Error("Only today's tags can be edited.");
    const updated = { ...entry, tags: normalizeTags(tags) };
    await queueWrite(owner, id, updated.date, updated);
    await writeEntry(updated);
    if (get().owner === owner)
      set({
        entries: get().entries.map((e) => (e.id === id ? updated : e)),
        summaries: get().summaries.filter((s) => s.date !== entry.date),
      });
  },
  async setSpaceActive(owner, id, active) {
    if (useDaywriteStore.getState().data.ownerId !== owner)
      throw new Error("Your account changed.");
    const entry = get().entries.find((e) => e.ownerId === owner && e.id === id);
    if (!entry?.space) return;
    const updated = { ...entry, space: { ...entry.space, active } };
    await queueWrite(owner, id, updated.date, updated);
    await writeEntry(updated);
    if (get().owner === owner)
      set({
        entries: get().entries.map((e) => (e.id === id ? updated : e)),
        summaries: get().summaries.filter((s) => s.date !== entry.date),
      });
  },
  async load(owner) {
    if (get().owner === owner) return;
    set({
      owner,
      entries: [],
      summaries: [],
      error: "",
      summaryError: "",
      summarizing: null,
    });
    try {
      const [entries, summaries] = await Promise.all([
        readEntries(owner),
        readSummaries(owner),
      ]);
      if (get().owner === owner) set({ entries, summaries });
    } catch {
      if (get().owner === owner)
        set({
          error:
            "Your journal could not be opened. Saved entries have been preserved.",
        });
    }
  },
  async saveSummary(summary) {
    if (useDaywriteStore.getState().data.ownerId !== summary.ownerId)
      throw new Error("Your account changed.");
    await writeSummary(summary);
    if (get().owner === summary.ownerId)
      set({
        summaries: [
          summary,
          ...get().summaries.filter((item) => item.date !== summary.date),
        ],
      });
  },
  async save(entry) {
    const app = useDaywriteStore.getState();
    if (app.data.ownerId !== entry.ownerId)
      throw new Error(
        "Your account changed. Reopen your journal before saving.",
      );
    const today = localDate(new Date(), app.data.preferences.timezone);
    if (!journalDateAllowed(entry.date, today, hasPro(app.entitlement)))
      throw new Error(
        entry.date > today
          ? "Future pages cannot be logged. Choose today instead."
          : "A new day has started, or this is a past date. Past-date logging requires Pro. Reopen today's page; your draft is safe.",
      );
    if (entry.space) {
      SpaceSchema.parse(entry.space);
      if (entry.space.kind === "habit" && entry.space.date !== today)
        throw new Error(
          "Daily habits start today. Use Just once for a future reminder.",
        );
      if (entry.space.date < today)
        throw new Error("Choose today or a future start date.");
      if (
        entry.space.kind === "once" &&
        new Date(`${entry.space.date}T${entry.space.time}:00`).getTime() <=
          Date.now()
      )
        throw new Error("Choose a future time for this reminder.");
      if (
        entry.space.notify &&
        !(await (
          await import("../services/notifications")
        ).notificationService.requestPermission())
      )
        throw new Error(
          "Notifications are unavailable or not allowed. Enable them in device settings, or turn off Notify me.",
        );
    }
    if (useDaywriteStore.getState().data.ownerId !== entry.ownerId)
      throw new Error("Your account changed.");
    const eligible = new Set(
      spacesFor(
        get().entries.filter((e) => e.id !== entry.id),
        entry.ownerId,
        entry.date,
      )
        .filter((s) => !s.done)
        .map((s) => s.id),
    );
    const valid = {
      ...entry,
      completedSpaceIds: [...new Set(entry.completedSpaceIds || [])].filter(
        (id) => eligible.has(id),
      ),
      timezone: app.data.preferences.timezone,
    };
    const oldDate = get().entries.find((item) => item.id === entry.id)?.date;
    await queueWrite(valid.ownerId, valid.id, valid.date, valid);
    await writeEntry(valid);
    if (get().owner === entry.ownerId)
      set({
        entries: [valid, ...get().entries.filter((e) => e.id !== entry.id)],
        summaries: get().summaries.filter(
          (summary) => summary.date !== valid.date && summary.date !== oldDate,
        ),
      });
  },
  async remove(owner, id) {
    if (useDaywriteStore.getState().data.ownerId !== owner)
      throw new Error("Your account changed.");
    const date = get().entries.find((entry) => entry.id === id)?.date;
    if (date) await queueWrite(owner, id, date, null);
    await removeEntry(owner, id);
    if (get().owner === owner)
      set({
        entries: get().entries.filter((e) => e.id !== id),
        summaries: get().summaries.filter((summary) => summary.date !== date),
      });
  },
}));
