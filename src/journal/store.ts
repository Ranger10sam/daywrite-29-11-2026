import { create } from "zustand";
import { readEntries, writeEntry, removeEntry } from "./repository";
import type { Entry } from "./model";
import { useDaywriteStore } from "../store/useDaywriteStore";
export const useJournal = create<{
  owner: string | null;
  entries: Entry[];
  error: string;
  load: (owner: string) => Promise<void>;
  save: (entry: Entry) => Promise<void>;
  remove: (owner: string, id: string) => Promise<void>;
}>((set, get) => ({
  owner: null,
  entries: [],
  error: "",
  async load(owner) {
    if (get().owner === owner) return;
    set({ owner, entries: [], error: "" });
    try {
      const entries = await readEntries(owner);
      if (get().owner === owner) set({ entries });
    } catch {
      if (get().owner === owner)
        set({
          error:
            "Your journal could not be opened. Saved entries have been preserved.",
        });
    }
  },
  async save(entry) {
    if (useDaywriteStore.getState().data.ownerId !== entry.ownerId)
      throw new Error(
        "Your account changed. Reopen your journal before saving.",
      );
    await writeEntry(entry);
    if (get().owner === entry.ownerId)
      set({
        entries: [entry, ...get().entries.filter((e) => e.id !== entry.id)],
      });
  },
  async remove(owner, id) {
    if (useDaywriteStore.getState().data.ownerId !== owner)
      throw new Error("Your account changed.");
    await removeEntry(owner, id);
    if (get().owner === owner)
      set({ entries: get().entries.filter((e) => e.id !== id) });
  },
}));
