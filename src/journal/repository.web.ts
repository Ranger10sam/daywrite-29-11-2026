import { EntrySchema, type Entry } from "./model";
const key = (owner: string) => `daywrite-journal-v1:${owner}`;
export async function readEntries(owner: string): Promise<Entry[]> {
  const raw = localStorage.getItem(key(owner));
  if (!raw) return [];
  const data = JSON.parse(raw);
  if (!Array.isArray(data))
    throw new Error(
      "Journal storage could not be read. Existing data was preserved.",
    );
  return data
    .map((e) => EntrySchema.parse(e))
    .filter((e) => e.ownerId === owner);
}
export async function writeEntry(entry: Entry) {
  const valid = EntrySchema.parse(entry);
  const existing = await readEntries(valid.ownerId);
  localStorage.setItem(
    key(valid.ownerId),
    JSON.stringify([valid, ...existing.filter((e) => e.id !== valid.id)]),
  );
}
export async function removeEntry(owner: string, id: string) {
  localStorage.setItem(
    key(owner),
    JSON.stringify((await readEntries(owner)).filter((e) => e.id !== id)),
  );
}
export async function clearEntries(owner: string) {
  localStorage.removeItem(key(owner));
}
