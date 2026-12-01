import { EntrySchema, type Entry } from "./model";
import { withEncryptedDatabase } from "../services/storage/encryptedDatabase";
async function prepare(
  db: Parameters<Parameters<typeof withEncryptedDatabase>[0]>[0],
) {
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS journal_entries (id TEXT NOT NULL, owner_id TEXT NOT NULL, date TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (owner_id,id))",
  );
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
  await withEncryptedDatabase(async (db) => {
    await prepare(db);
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
  await withEncryptedDatabase(async (db) => {
    await prepare(db);
    await db.runAsync(
      "DELETE FROM journal_entries WHERE owner_id = ? AND id = ?",
      owner,
      id,
    );
  });
}
export async function clearEntries(owner: string) {
  await withEncryptedDatabase(async (db) => {
    await prepare(db);
    await db.runAsync("DELETE FROM journal_entries WHERE owner_id = ?", owner);
  });
}
