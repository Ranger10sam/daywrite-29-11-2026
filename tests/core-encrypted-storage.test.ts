import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyData, uuid } from "../src/core/engine";

const native = vi.hoisted(() => ({
  key: null as string | null,
  cipher: "4.10.0" as string | undefined,
  calls: [] as string[],
  secureNames: [] as string[],
  closed: 0,
  holdSnapshot: undefined as Promise<void> | undefined,
  snapshotStarted: undefined as (() => void) | undefined,
  failOutboxOnce: false,
  failRollbackOnce: false,
}));
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (name: string) => {
    native.secureNames.push(name);
    native.calls.push("secure:get");
    return native.key;
  },
  setItemAsync: async (name: string, value: string) => {
    native.secureNames.push(name);
    native.calls.push("secure:set");
    native.key = value;
  },
}));
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: async (length: number) => new Uint8Array(length).fill(7),
}));
vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: async (name: string) => {
    native.calls.push(`open:${name}`);
    return {
      execAsync: async (sql: string) => {
        native.calls.push(
          sql.startsWith("PRAGMA key")
            ? "key"
            : sql.startsWith("PRAGMA journal_mode")
              ? "migrate"
              : sql,
        );
        if (sql === "ROLLBACK" && native.failRollbackOnce) {
          native.failRollbackOnce = false;
          throw new Error("Rollback failed");
        }
      },
      getFirstAsync: async (sql: string) => {
        native.calls.push(sql);
        return sql === "PRAGMA cipher_version"
          ? native.cipher
            ? { cipher_version: native.cipher }
            : null
          : sql === "PRAGMA user_version"
            ? { user_version: 0 }
            : null;
      },
      runAsync: async (sql: string) => {
        native.calls.push(`run:${sql}`);
        if (sql.startsWith("INSERT INTO app_state")) {
          native.snapshotStarted?.();
          await native.holdSnapshot;
        }
        if (
          sql.startsWith("INSERT INTO sync_outbox") &&
          native.failOutboxOnce
        ) {
          native.failOutboxOnce = false;
          throw new Error("Outbox write failed");
        }
      },
      closeAsync: async () => {
        native.closed++;
      },
    };
  },
}));
beforeEach(() => {
  vi.resetModules();
  native.key = null;
  native.cipher = "4.10.0";
  native.calls = [];
  native.secureNames = [];
  native.closed = 0;
  native.holdSnapshot = undefined;
  native.snapshotStarted = undefined;
  native.failOutboxOnce = false;
  native.failRollbackOnce = false;
});
describe("native encrypted connection adapter (mocked bridge, not SQLCipher verification)", () => {
  it("discards a connection after rollback failure and keys its replacement before more work", async () => {
    const { withEncryptedDatabase, withEncryptedTransaction } =
      await import("../src/services/storage/encryptedDatabase");
    native.failRollbackOnce = true;
    const results = await Promise.allSettled([
      withEncryptedTransaction(async () => {
        throw new Error("Mutation failed");
      }),
      withEncryptedDatabase(async (connection) =>
        connection.runAsync("after-failed-rollback"),
      ),
    ]);
    expect(results[0]?.status).toBe("rejected");
    expect(results[1]?.status).toBe("fulfilled");
    expect(native.closed).toBe(1);
    expect(
      native.calls.filter((call) => call.startsWith("open:")),
    ).toHaveLength(2);
    expect(native.calls.filter((call) => call === "key")).toHaveLength(2);
    expect(native.calls.lastIndexOf("key")).toBeLessThan(
      native.calls.indexOf("run:after-failed-rollback"),
    );
  });
  it("serializes a concurrent draft write after snapshot COMMIT on the original keyed connection", async () => {
    const { saveData } = await import("../src/services/storage/persistence");
    const { draftStorage } = await import("../src/services/drafts");
    let release!: () => void;
    native.holdSnapshot = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      native.snapshotStarted = resolve;
    });
    const save = saveData(emptyData());
    await started;
    const draft = draftStorage.setItem("concurrent", "private draft");
    await Promise.resolve();
    expect(
      native.calls.some((call) => call.startsWith("run:INSERT INTO metadata")),
    ).toBe(false);
    release();
    await Promise.all([save, draft]);
    const begin = native.calls.indexOf("BEGIN IMMEDIATE");
    const commit = native.calls.indexOf("COMMIT");
    const draftWrite = native.calls.findIndex((call) =>
      call.startsWith("run:INSERT INTO metadata"),
    );
    expect(native.calls.indexOf("key")).toBeLessThan(begin);
    expect(begin).toBeGreaterThan(
      native.calls.indexOf("PRAGMA cipher_version"),
    );
    expect(commit).toBeGreaterThan(begin);
    expect(draftWrite).toBeGreaterThan(commit);
    expect(
      native.calls.filter((call) => call.startsWith("open:")),
    ).toHaveLength(1);
  });
  it("rolls back a failed outbox write before allowing the next queued draft write", async () => {
    const { saveData } = await import("../src/services/storage/persistence");
    const { draftStorage } = await import("../src/services/drafts");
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
    native.failOutboxOnce = true;
    const results = await Promise.allSettled([
      saveData(data),
      draftStorage.setItem("after-failure", "kept separately"),
    ]);
    expect(results[0]?.status).toBe("rejected");
    expect(results[1]?.status).toBe("fulfilled");
    expect(native.calls).not.toContain("COMMIT");
    expect(native.calls.indexOf("ROLLBACK")).toBeGreaterThan(
      native.calls.indexOf("BEGIN IMMEDIATE"),
    );
    expect(
      native.calls.findIndex((call) =>
        call.startsWith("run:INSERT INTO metadata"),
      ),
    ).toBeGreaterThan(native.calls.indexOf("ROLLBACK"));
    expect(
      native.calls.filter((call) => call.startsWith("open:")),
    ).toHaveLength(1);
  });
  it("queues guest namespace reads and metadata creation with the same keyed connection", async () => {
    const { loadData } = await import("../src/services/storage/persistence");
    const { draftStorage } = await import("../src/services/drafts");
    await Promise.all([loadData(), draftStorage.getItem("draft")]);
    expect(
      native.calls.filter((call) => call.startsWith("open:")),
    ).toHaveLength(1);
    expect(
      native.calls.filter((call) =>
        call.startsWith("run:INSERT INTO metadata"),
      ),
    ).toHaveLength(1);
    const snapshotRead = native.calls.findIndex((call) =>
      call.startsWith("SELECT snapshot"),
    );
    const lastMetadataRead = native.calls.lastIndexOf(
      "SELECT value FROM metadata WHERE key = ?",
    );
    expect(lastMetadataRead).toBeGreaterThan(snapshotRead);
  });
  it("creates a secure random key and supplies it before reads or WAL setup", async () => {
    const { getEncryptedDatabase } =
      await import("../src/services/storage/encryptedDatabase");
    await getEncryptedDatabase();
    expect(native.key).toMatch(/^[0-9a-f]{64}$/);
    expect(native.calls).toEqual([
      "secure:get",
      "secure:set",
      "open:daywrite.encrypted.db",
      "key",
      "PRAGMA cipher_version",
      "PRAGMA user_version",
      "migrate",
    ]);
  });
  it("opens existing encrypted data with its original secure key and database name", async () => {
    native.key = "a".repeat(64);
    const { getEncryptedDatabase } =
      await import("../src/services/storage/encryptedDatabase");
    await getEncryptedDatabase();
    expect(native.secureNames).toEqual(["daywrite.database-key.v1"]);
    expect(native.calls).toContain("open:daywrite.encrypted.db");
    expect(native.calls).not.toContain("secure:set");
  });
  it("refuses a build without SQLCipher before schema access", async () => {
    native.cipher = undefined;
    const { getEncryptedDatabase } =
      await import("../src/services/storage/encryptedDatabase");
    await expect(getEncryptedDatabase()).rejects.toThrow(
      "does not have SQLCipher",
    );
    expect(native.calls).not.toContain("PRAGMA user_version");
    expect(native.calls).not.toContain("migrate");
    expect(native.closed).toBe(1);
  });
  it("refuses a malformed stored key without opening or erasing a database", async () => {
    native.key = "not-a-key";
    const { getEncryptedDatabase } =
      await import("../src/services/storage/encryptedDatabase");
    await expect(getEncryptedDatabase()).rejects.toThrow("key is invalid");
    expect(native.calls).toEqual(["secure:get"]);
  });
  it("shares one keyed connection across concurrent snapshot and draft callers", async () => {
    native.key = "a".repeat(64);
    const { getEncryptedDatabase } =
      await import("../src/services/storage/encryptedDatabase");
    const [a, b] = await Promise.all([
      getEncryptedDatabase(),
      getEncryptedDatabase(),
    ]);
    expect(a).toBe(b);
    expect(
      native.calls.filter((call) => call.startsWith("open:")),
    ).toHaveLength(1);
    expect(native.calls).not.toContain("secure:set");
  });
});
