import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import {
  readEntries,
  writeEntry,
  removeEntry,
  clearEntries,
} from "../src/journal/repository";
import { EntrySchema, privateReflection } from "../src/journal/model";
const state = vi.hoisted(() => ({ db: null as unknown as DatabaseSync }));
vi.mock("../src/services/storage/encryptedDatabase", () => ({
  withEncryptedDatabase: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      execAsync: async (sql: string) => state.db.exec(sql),
      runAsync: async (sql: string, ...params: (string | number)[]) =>
        state.db.prepare(sql).run(...params),
      getAllAsync: async (sql: string, ...params: string[]) =>
        state.db.prepare(sql).all(...params),
    }),
}));
const a = "37f69ed2-66ab-47a7-9a4d-8895d88d9020",
  b = "192253b8-4919-44c5-9373-2c365c8ad177";
const entry = (owner: string) =>
  EntrySchema.parse({
    ...privateReflection("A quiet day.", null),
    id: a,
    ownerId: owner,
    date: "2026-12-01",
    createdAt: "2026-12-01T08:00:00Z",
    text: "A quiet day.",
    source: "manual",
  });
beforeEach(() => {
  state.db = new DatabaseSync(":memory:");
});
afterEach(() => state.db.close());
it("persists journals with parameter binding and owner-scoped identities in actual SQLite", async () => {
  await writeEntry(entry(a));
  await writeEntry(entry(b));
  await writeEntry({ ...entry(a), title: "Updated" });
  expect(await readEntries(a)).toHaveLength(1);
  expect((await readEntries(a))[0]?.title).toBe("Updated");
  expect((await readEntries(b))[0]?.title).toBe("A quiet day");
  await removeEntry(a, a);
  expect(await readEntries(a)).toEqual([]);
  expect(await readEntries(b)).toHaveLength(1);
  await clearEntries(b);
  expect(await readEntries(b)).toEqual([]);
});
