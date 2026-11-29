import { withEncryptedDatabase } from "./storage/encryptedDatabase";

export const draftStorage = {
  async getItem(key: string): Promise<string | null> {
    return withEncryptedDatabase(async (connection) => {
      const row = await connection.getFirstAsync<{ value: string }>(
        "SELECT value FROM metadata WHERE key = ?",
        `draft:${key}`,
      );
      return row?.value ?? null;
    });
  },
  async setItem(key: string, value: string): Promise<void> {
    await withEncryptedDatabase(async (connection) => {
      await connection.runAsync(
        "INSERT INTO metadata (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        `draft:${key}`,
        value,
      );
    });
  },
  async removeItem(key: string): Promise<void> {
    await withEncryptedDatabase(async (connection) => {
      await connection.runAsync(
        "DELETE FROM metadata WHERE key = ?",
        `draft:${key}`,
      );
    });
  },
};
