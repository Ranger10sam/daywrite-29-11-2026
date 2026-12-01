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
export const useJournal = create<{
  owner: string | null;
  entries: Entry[];
  summaries: DaySummary[];
  summaryError: string;
  summarizing: string | null;
  saveSummary: (summary: DaySummary) => Promise<void>;
  error: string;
  load: (owner: string) => Promise<void>;
  save: (entry: Entry) => Promise<void>;
  remove: (owner: string, id: string) => Promise<void>;
}>((set, get) => ({
  owner: null,
  entries: [],
  summaries: [],
  summaryError: "",
  summarizing: null,
  error: "",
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
    const valid = { ...entry, timezone: app.data.preferences.timezone };
    const oldDate = get().entries.find((item) => item.id === entry.id)?.date;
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
    await removeEntry(owner, id);
    if (get().owner === owner)
      set({
        entries: get().entries.filter((e) => e.id !== id),
        summaries: get().summaries.filter((summary) => summary.date !== date),
      });
  },
}));
