import { withEncryptedDatabase } from "../services/storage/encryptedDatabase";
import type { SqliteExecutor } from "../services/storage/sqliteRepository";
import { HabitRecordSchema, type Habit, type HabitRecord } from "./habits";

async function prepare(db: Pick<SqliteExecutor, "execAsync">) {
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS journal_habits (owner_id TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (owner_id,id))",
  );
}

export function readHabitRecords(owner: string): Promise<HabitRecord[]> {
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    const rows = await db.getAllAsync<{ value: string }>(
      "SELECT value FROM journal_habits WHERE owner_id = ?",
      owner,
    );
    return rows
      .map((row) => HabitRecordSchema.parse(JSON.parse(row.value)))
      .filter((item) => item.ownerId === owner);
  });
}

export function writeHabitRecord(record: HabitRecord) {
  const valid = HabitRecordSchema.parse(record);
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    await db.runAsync(
      "INSERT OR REPLACE INTO journal_habits(owner_id,id,value) VALUES (?,?,?)",
      valid.ownerId,
      valid.id,
      JSON.stringify(valid),
    );
  });
}

export function removeHabitRecord(owner: string, id: string) {
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    await db.runAsync(
      "DELETE FROM journal_habits WHERE owner_id = ? AND id = ?",
      owner,
      id,
    );
  });
}

export function preserveHabitDefinitions(habits: Habit[]) {
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    for (const habit of habits) {
      const valid = HabitRecordSchema.parse(habit);
      await db.runAsync(
        "INSERT OR IGNORE INTO journal_habits(owner_id,id,value) VALUES (?,?,?)",
        valid.ownerId,
        valid.id,
        JSON.stringify(valid),
      );
    }
  });
}

export function clearHabitRecords(owner: string) {
  return withEncryptedDatabase(async (db) => {
    await prepare(db);
    await db.runAsync("DELETE FROM journal_habits WHERE owner_id = ?", owner);
  });
}
