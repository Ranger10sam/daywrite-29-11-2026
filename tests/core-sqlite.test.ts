import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { emptyData, uuid } from "../src/core/engine";
import {
  migrateDatabase,
  deleteOwner,
  readSnapshot,
  writeSnapshot,
  withImmediateTransaction,
  type SqliteExecutor,
} from "../src/services/storage/sqliteRepository";

const databases: DatabaseSync[] = [];
function database() {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  const adapter: SqliteExecutor = {
    async execAsync(sql) {
      db.exec(sql);
    },
    async runAsync(sql, ...params) {
      return db.prepare(sql).run(...params);
    },
    async getFirstAsync<T>(sql: string, ...params: (string | number | null)[]) {
      return (db.prepare(sql).get(...params) as T | undefined) ?? null;
    },
  };
  return { db, adapter };
}
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});
describe("actual SQLite repository integration (Node SQLite, not Android)", () => {
  it("upgrades a v1 database without altering owner snapshots or durable queue bytes", async () => {
    const { db, adapter } = database();
    await migrateDatabase(adapter);
    const original = { ...emptyData(), schemaVersion: 1 as const };
    delete original.companion;
    const raw = JSON.stringify(original);
    await writeSnapshot(adapter, original);
    db.exec("PRAGMA user_version = 1");
    await migrateDatabase(adapter);
    expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(2);
    expect(
      db
        .prepare("SELECT snapshot FROM app_state WHERE owner_id=?")
        .get(original.ownerId)?.snapshot,
    ).toBe(raw);
    expect((await readSnapshot(adapter, original.ownerId))?.schemaVersion).toBe(
      1,
    );
  });
  it("deletes an account and its unfinished drafts without touching another account", async () => {
    const { db, adapter } = database();
    await migrateDatabase(adapter);
    const a = emptyData(),
      b = emptyData();
    await writeSnapshot(adapter, a);
    await writeSnapshot(adapter, b);
    for (const owner of [a.ownerId, b.ownerId]) {
      db.prepare("INSERT INTO metadata VALUES (?,?)").run(
        `draft:daywrite.draft.${owner}`,
        "private onboarding draft",
      );
      db.prepare("INSERT INTO metadata VALUES (?,?)").run(
        `draft:journey-edit:${owner}:goal`,
        "private unfinished edit",
      );
      db.prepare("INSERT INTO sync_outbox VALUES (?,?,?)").run(
        uuid(),
        owner,
        "{}",
      );
    }
    await withImmediateTransaction(adapter, (connection) =>
      deleteOwner(connection, a.ownerId),
    );
    expect(await readSnapshot(adapter, a.ownerId)).toBeNull();
    expect(await readSnapshot(adapter, b.ownerId)).not.toBeNull();
    const drafts = db
      .prepare("SELECT key FROM metadata")
      .all()
      .map((r) => String(r.key));
    expect(drafts).toHaveLength(2);
    expect(drafts.every((key) => key.includes(b.ownerId))).toBe(true);
    expect(
      db
        .prepare("SELECT COUNT(*) AS count FROM sync_outbox WHERE owner_id=?")
        .get(a.ownerId)?.count,
    ).toBe(0);
    expect(
      db
        .prepare("SELECT COUNT(*) AS count FROM sync_outbox WHERE owner_id=?")
        .get(b.ownerId)?.count,
    ).toBe(1);
  });
  it("rejects a malformed durable outbox while preserving stored bytes", async () => {
    const { db, adapter } = database();
    await migrateDatabase(adapter);
    const data = emptyData();
    const raw = JSON.stringify({
      ...data,
      outbox: [{ id: "invalid", entity: "unknown" }],
    });
    db.prepare("INSERT INTO app_state VALUES (?,?,?)").run(
      data.ownerId,
      raw,
      data.updatedAt,
    );
    await expect(readSnapshot(adapter, data.ownerId)).rejects.toThrow();
    expect(
      db
        .prepare("SELECT snapshot FROM app_state WHERE owner_id=?")
        .get(data.ownerId)?.snapshot,
    ).toBe(raw);
  });
  it("migrates repeatedly and isolates account namespaces", async () => {
    const { adapter } = database();
    await migrateDatabase(adapter);
    await migrateDatabase(adapter);
    const a = emptyData(),
      b = emptyData();
    a.preferences.displayName = "One";
    b.preferences.displayName = "Two";
    await writeSnapshot(adapter, a);
    await writeSnapshot(adapter, b);
    expect(
      (await readSnapshot(adapter, a.ownerId))?.preferences.displayName,
    ).toBe("One");
    expect(
      (await readSnapshot(adapter, b.ownerId))?.preferences.displayName,
    ).toBe("Two");
    expect(await readSnapshot(adapter, uuid())).toBeNull();
  });
  it("rolls back state when durable outbox insertion fails", async () => {
    const { db, adapter } = database();
    await migrateDatabase(adapter);
    const data = emptyData();
    await writeSnapshot(adapter, data);
    const duplicateId = uuid();
    const op = {
      id: duplicateId,
      entity: "journey_notes" as const,
      entityId: uuid(),
      kind: "upsert" as const,
      payload: {},
      baseVersion: 0,
      attempts: 0,
      nextAttemptAt: new Date().toISOString(),
      status: "pending" as const,
    };
    const changed = {
      ...data,
      preferences: { ...data.preferences, displayName: "Must roll back" },
      outbox: [op, op],
    };
    await expect(
      withImmediateTransaction(adapter, (connection) =>
        writeSnapshot(connection, changed),
      ),
    ).rejects.toThrow();
    expect(
      (await readSnapshot(adapter, data.ownerId))?.preferences.displayName,
    ).toBe("");
    expect(
      db.prepare("SELECT count(*) AS count FROM sync_outbox").get()?.count,
    ).toBe(0);
  });
  it("commits snapshot and outbox together and survives reload", async () => {
    const { db, adapter } = database();
    await migrateDatabase(adapter);
    const data = emptyData();
    data.outbox.push({
      id: uuid(),
      entity: "user_preferences",
      entityId: data.ownerId,
      kind: "upsert",
      payload: data.preferences,
      baseVersion: 0,
      attempts: 0,
      nextAttemptAt: new Date().toISOString(),
      status: "pending",
    });
    await withImmediateTransaction(adapter, (connection) =>
      writeSnapshot(connection, data),
    );
    expect((await readSnapshot(adapter, data.ownerId))?.outbox).toHaveLength(1);
    expect(
      db.prepare("SELECT count(*) AS count FROM sync_outbox").get()?.count,
    ).toBe(1);
  });
  it("fails closed on corrupt snapshots while preserving original bytes", async () => {
    const { db, adapter } = database();
    await migrateDatabase(adapter);
    const id = uuid();
    db.prepare("INSERT INTO app_state VALUES (?,?,?)").run(
      id,
      "{bad json",
      new Date().toISOString(),
    );
    await expect(readSnapshot(adapter, id)).rejects.toThrow();
    expect(
      db.prepare("SELECT snapshot FROM app_state WHERE owner_id=?").get(id)
        ?.snapshot,
    ).toBe("{bad json");
  });
});
