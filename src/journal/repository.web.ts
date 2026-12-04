import {
  EntrySchema,
  DaySummarySchema,
  type DaySummary,
  type Entry,
} from "./model";
import { dayRevision } from "./daily";
const key = (owner: string) => `daywrite-journal-v1:${owner}`;
const summaryKey = (owner: string) => `daywrite-journal-summaries-v1:${owner}`;
function summariesFor(owner: string): DaySummary[] {
  const raw = localStorage.getItem(summaryKey(owner));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed))
    throw new Error(
      "Daily reflections could not be read. Existing data was preserved.",
    );
  return parsed
    .map((value) => DaySummarySchema.parse(value))
    .filter((summary) => summary.ownerId === owner);
}
export async function readSummaries(owner: string): Promise<DaySummary[]> {
  return summariesFor(owner);
}
export async function writeSummary(summary: DaySummary) {
  const valid = DaySummarySchema.parse(summary);
  const existing = summariesFor(valid.ownerId);
  const entries = entriesFor(valid.ownerId).filter(
    (entry) => entry.date === valid.date,
  );
  if (!entries.length || dayRevision(entries) !== valid.revision)
    throw new Error(
      "These moments changed. Generate the daily reflection again.",
    );
  localStorage.setItem(
    summaryKey(valid.ownerId),
    JSON.stringify([
      valid,
      ...existing.filter((item) => item.date !== valid.date),
    ]),
  );
}
function entriesFor(owner: string): Entry[] {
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
export async function readEntries(owner: string): Promise<Entry[]> {
  return entriesFor(owner);
}
export async function writeEntry(entry: Entry) {
  const valid = EntrySchema.parse(entry);
  const existing = entriesFor(valid.ownerId);
  const oldDate = existing.find((item) => item.id === valid.id)?.date;
  const summaries = summariesFor(valid.ownerId);
  localStorage.setItem(
    summaryKey(valid.ownerId),
    JSON.stringify(
      summaries.filter(
        (item) => item.date !== valid.date && item.date !== oldDate,
      ),
    ),
  );
  localStorage.setItem(
    key(valid.ownerId),
    JSON.stringify([valid, ...existing.filter((e) => e.id !== valid.id)]),
  );
}
export async function removeEntry(owner: string, id: string) {
  const entries = entriesFor(owner);
  const date = entries.find((entry) => entry.id === id)?.date;
  localStorage.setItem(
    summaryKey(owner),
    JSON.stringify(summariesFor(owner).filter((item) => item.date !== date)),
  );
  localStorage.setItem(
    key(owner),
    JSON.stringify(entries.filter((e) => e.id !== id)),
  );
}
export async function clearEntries(owner: string) {
  localStorage.removeItem(key(owner));
  localStorage.removeItem(summaryKey(owner));
}
