import {
  EntrySchema,
  DaySummarySchema,
  type DaySummary,
  type Entry,
} from "./model";
import {
  withEncryptedDatabase,
  withEncryptedTransaction,
} from "../services/storage/encryptedDatabase";
import type { SqliteExecutor } from "../services/storage/sqliteRepository";
import { dayRevision } from "./daily";
async function prepare(db: Pick<SqliteExecutor, "execAsync">) {
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS journal_entries (id TEXT NOT NULL, owner_id TEXT NOT NULL, date TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (owner_id,id))",
  );
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS journal_day_summaries (owner_id TEXT NOT NULL, date TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (owner_id,date))",
  );
}
export async function readSummaries(owner: string): Promise<DaySummary[]> {
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    const rows = await db.getAllAsync<{ value: string }>(
      "SELECT value FROM journal_day_summaries WHERE owner_id = ? ORDER BY date DESC",
      owner,
    );
    return rows
      .map((row) => DaySummarySchema.parse(JSON.parse(row.value)))
      .filter((summary) => summary.ownerId === owner);
  });
}
export async function writeSummary(summary: DaySummary) {
  const valid = DaySummarySchema.parse(summary);
  await withEncryptedDatabase(async (db) => {
    await prepare(db);
    const rows = await db.getAllAsync<{ value: string }>(
      "SELECT value FROM journal_entries WHERE owner_id = ? AND date = ?",
      valid.ownerId,
      valid.date,
    );
    const entries = rows.map((row) => EntrySchema.parse(JSON.parse(row.value)));
    if (!entries.length || dayRevision(entries) !== valid.revision)
      throw new Error(
        "These moments changed. Generate the daily reflection again.",
      );
    await db.runAsync(
      "INSERT OR REPLACE INTO journal_day_summaries(owner_id,date,value) VALUES (?,?,?)",
      valid.ownerId,
      valid.date,
      JSON.stringify(valid),
    );
  });
}
export async function readEntries(owner: string): Promise<Entry[]> {
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    const rows = await db.getAllAsync<{ value: string }>(
      "SELECT value FROM journal_entries WHERE owner_id = ? ORDER BY date DESC",
      owner,
    );
    return rows
      .map((r) => EntrySchema.parse(JSON.parse(r.value)))
      .filter((e) => e.ownerId === owner);
  });
}
export async function writeEntry(entry: Entry) {
  const valid = EntrySchema.parse(entry);
  await withEncryptedTransaction(async (db) => {
    await prepare(db);
    await db.runAsync(
      "DELETE FROM journal_day_summaries WHERE owner_id = ? AND (date = ? OR date IN (SELECT date FROM journal_entries WHERE owner_id = ? AND id = ?))",
      valid.ownerId,
      valid.date,
      valid.ownerId,
      valid.id,
    );
    await db.runAsync(
      "INSERT OR REPLACE INTO journal_entries(id,owner_id,date,value) VALUES (?,?,?,?)",
      valid.id,
      valid.ownerId,
      valid.date,
      JSON.stringify(valid),
    );
  });
}
export async function removeEntry(owner: string, id: string) {
  await withEncryptedTransaction(async (db) => {
    await prepare(db);
    await db.runAsync(
      "DELETE FROM journal_day_summaries WHERE owner_id = ? AND date IN (SELECT date FROM journal_entries WHERE owner_id = ? AND id = ?)",
      owner,
      owner,
      id,
    );
    await db.runAsync(
      "DELETE FROM journal_entries WHERE owner_id = ? AND id = ?",
      owner,
      id,
    );
  });
}
export async function clearEntries(owner: string) {
  await withEncryptedTransaction(async (db) => {
    await prepare(db);
    await db.runAsync("DELETE FROM journal_entries WHERE owner_id = ?", owner);
    await db.runAsync(
      "DELETE FROM journal_day_summaries WHERE owner_id = ?",
      owner,
    );
  });
}
