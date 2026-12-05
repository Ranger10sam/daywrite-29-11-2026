import { PersistedDataSchema } from "../../core/schema";
import type { DaywriteData } from "../../core/types";

export interface SqliteExecutor {
  execAsync(sql: string): Promise<void>;
  runAsync(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<unknown>;
  getFirstAsync<T>(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<T | null>;
}

export class TransactionRollbackError extends Error {
  constructor(
    readonly originalError: unknown,
    readonly rollbackError: unknown,
  ) {
    super(
      "The local transaction could not be rolled back. The connection has been closed to protect your data.",
    );
    this.name = "TransactionRollbackError";
  }
}

/** The caller must serialize access to this exact connection for the entire callback. */
export async function withImmediateTransaction<T>(
  connection: SqliteExecutor,
  action: (connection: SqliteExecutor) => Promise<T>,
): Promise<T> {
  await connection.execAsync("BEGIN IMMEDIATE");
  try {
    const result = await action(connection);
    await connection.execAsync("COMMIT");
    return result;
  } catch (error) {
    try {
      await connection.execAsync("ROLLBACK");
    } catch (rollbackError) {
      throw new TransactionRollbackError(error, rollbackError);
    }
    throw error;
  }
}
export async function migrateDatabase(
  connection: SqliteExecutor,
): Promise<void> {
  const version = await connection.getFirstAsync<{ user_version: number }>(
    "PRAGMA user_version",
  );
  if ((version?.user_version ?? 0) > 2)
    throw new Error(
      "This database was created by a newer version of DayWrite. Update the app to open it.",
    );
  await connection.execAsync(
    "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS app_state (owner_id TEXT PRIMARY KEY, snapshot TEXT NOT NULL, updated_at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sync_outbox (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, operation TEXT NOT NULL); CREATE INDEX IF NOT EXISTS idx_outbox_owner ON sync_outbox(owner_id); PRAGMA user_version = 2;",
  );
}
export async function readSnapshot(
  connection: SqliteExecutor,
  ownerId: string,
): Promise<DaywriteData | null> {
  const row = await connection.getFirstAsync<{ snapshot: string }>(
    "SELECT snapshot FROM app_state WHERE owner_id = ?",
    ownerId,
  );
  if (!row) return null;
  const raw = PersistedDataSchema.parse(JSON.parse(row.snapshot));
  if (raw.ownerId !== ownerId)
    throw new Error(
      "Local data validation failed. The original database has been preserved.",
    );
  return raw;
}
/** Must be called inside a transaction: state and queued cloud operations commit together. */
export async function writeSnapshot(
  connection: SqliteExecutor,
  data: DaywriteData,
): Promise<void> {
  await connection.runAsync(
    "INSERT INTO app_state (owner_id,snapshot,updated_at) VALUES (?,?,?) ON CONFLICT(owner_id) DO UPDATE SET snapshot=excluded.snapshot,updated_at=excluded.updated_at",
    data.ownerId,
    JSON.stringify(data),
    data.updatedAt,
  );
  await connection.runAsync(
    "DELETE FROM sync_outbox WHERE owner_id = ?",
    data.ownerId,
  );
  for (const operation of data.outbox)
    await connection.runAsync(
      "INSERT INTO sync_outbox (id,owner_id,operation) VALUES (?,?,?)",
      operation.id,
      data.ownerId,
      JSON.stringify(operation),
    );
}

/** Call inside a transaction; remove unfinished edits as well as accepted records. */
export async function deleteOwner(
  connection: SqliteExecutor,
  ownerId: string,
): Promise<void> {
  await connection.runAsync(
    "DELETE FROM app_state WHERE owner_id = ?",
    ownerId,
  );
  await connection.runAsync(
    "DELETE FROM sync_outbox WHERE owner_id = ?",
    ownerId,
  );
  await connection.runAsync(
    "DELETE FROM metadata WHERE key = ? OR key LIKE ? OR key = ?",
    `draft:daywrite.draft.${ownerId}`,
    `draft:journey-edit:${ownerId}:%`,
    `draft:companion-capture:${ownerId}`,
  );
}
