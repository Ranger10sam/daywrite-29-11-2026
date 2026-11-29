import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import {
  migrateDatabase,
  TransactionRollbackError,
  withImmediateTransaction,
  type SqliteExecutor,
} from "./sqliteRepository";

const KEY_NAME = "daywrite.database-key.v1";
export const ENCRYPTED_DATABASE_NAME = "daywrite.encrypted.db";
let connectionPromise: Promise<SQLite.SQLiteDatabase> | undefined;
let operationQueue: Promise<void> = Promise.resolve();

/** Use the supplied keyed connection directly inside action; do not nest queue wrappers. */
export function withEncryptedDatabase<T>(
  action: (connection: SQLite.SQLiteDatabase) => Promise<T>,
): Promise<T> {
  const operation = operationQueue.then(async () =>
    action(await getEncryptedDatabase()),
  );
  operationQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}

/** Expo's exclusive helper opens a new unkeyed connection before its callback. */
export function withEncryptedTransaction<T>(
  action: (connection: SqliteExecutor) => Promise<T>,
): Promise<T> {
  return withEncryptedDatabase(async (connection) => {
    try {
      return await withImmediateTransaction(connection, action);
    } catch (error) {
      if (error instanceof TransactionRollbackError) {
        await connection.closeAsync().catch(() => undefined);
        connectionPromise = undefined;
      }
      throw error;
    }
  });
}

/** Native only. Fail closed unless the development/release build actually supports SQLCipher. */
export function getEncryptedDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!connectionPromise)
    connectionPromise = openEncryptedDatabase().catch((error) => {
      connectionPromise = undefined;
      throw error;
    });
  return connectionPromise;
}
async function openEncryptedDatabase(): Promise<SQLite.SQLiteDatabase> {
  let key = await SecureStore.getItemAsync(KEY_NAME);
  if (key === null) {
    const bytes = await Crypto.getRandomBytesAsync(32);
    key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
    await SecureStore.setItemAsync(KEY_NAME, key);
  }
  if (!/^[a-f0-9]{64}$/.test(key))
    throw new Error(
      "The local database key is invalid. Existing data has been preserved. Restore a verified backup or contact support.",
    );
  const connection = await SQLite.openDatabaseAsync(ENCRYPTED_DATABASE_NAME);
  try {
    // Interpolation is restricted to a validated, generated 256-bit hexadecimal key.
    // No database reads or WAL setup happen before the key is supplied.
    await connection.execAsync(`PRAGMA key = "x'${key}'";`);
    const cipher = await connection.getFirstAsync<{ cipher_version?: string }>(
      "PRAGMA cipher_version",
    );
    if (!cipher?.cipher_version?.trim())
      throw new Error(
        "This build does not have SQLCipher enabled. Install a Daywrite development or release build with encrypted SQLite support.",
      );
    await migrateDatabase(connection);
    return connection;
  } catch (error) {
    await connection.closeAsync().catch(() => undefined);
    if (error instanceof Error && error.message.includes("SQLCipher"))
      throw error;
    throw new Error(
      "The encrypted database could not be opened. Its files have been preserved. Use the matching device key or restore a verified backup.",
    );
  }
}
