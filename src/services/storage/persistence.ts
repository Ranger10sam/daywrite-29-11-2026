import { emptyData } from "../../core/engine";
import type { DaywriteData } from "../../core/types";
import { deleteOwner, readSnapshot, writeSnapshot } from "./sqliteRepository";

import {
  withEncryptedDatabase,
  withEncryptedTransaction,
} from "./encryptedDatabase";
export async function loadData(ownerId?: string): Promise<DaywriteData> {
  return withEncryptedDatabase(async (connection) => {
    const guest = await connection.getFirstAsync<{ value: string }>(
      "SELECT value FROM metadata WHERE key = ?",
      "guest_owner",
    );
    const fresh = emptyData();
    const resolvedOwner = ownerId ?? guest?.value ?? fresh.ownerId;
    if (!ownerId && !guest)
      await connection.runAsync(
        "INSERT INTO metadata (key,value) VALUES (?,?)",
        "guest_owner",
        resolvedOwner,
      );
    return (
      (await readSnapshot(connection, resolvedOwner)) ?? {
        ...fresh,
        ownerId: resolvedOwner,
      }
    );
  });
}
export async function saveData(data: DaywriteData): Promise<void> {
  await withEncryptedTransaction(async (transaction) => {
    await writeSnapshot(transaction, data);
  });
}
export async function deleteData(ownerId: string): Promise<void> {
  await withEncryptedTransaction(async (transaction) => {
    await deleteOwner(transaction, ownerId);
  });
}
