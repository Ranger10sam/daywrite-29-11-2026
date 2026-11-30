import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  verifyOfflineTicket,
  OFFLINE_TICKET_MAX_AGE_MS,
} from "../src/services/billing/offlineTicket";
import {
  cacheOfflineEntitlement,
  clearOfflineEntitlement,
  readOfflineEntitlement,
  recordOfflineDenial,
  getOfflineDenialRevision,
} from "../src/services/billing/offlineCache";

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async (key: string) => stored.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    stored.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    stored.delete(key);
  }),
}));

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const publicJwk = publicKey.export({ format: "jwk" });
const publicHex = Buffer.from(publicJwk.x!, "base64url").toString("hex");
const owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020";
const otherOwner = "192253b8-4919-44c5-9373-2c365c8ad177";
const now = Date.parse("2026-11-29T12:00:00.000Z");
const claims = {
  version: 1,
  sub: owner,
  pro: true,
  verifiedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + OFFLINE_TICKET_MAX_AGE_MS).toISOString(),
  aud: "daywrite-google-play-offline-v1",
};
function ticketFor(patch: Record<string, unknown> = {}) {
  const payload = Buffer.from(JSON.stringify({ ...claims, ...patch }));
  return {
    payload: payload.toString("base64url"),
    signature: sign(null, payload, privateKey).toString("base64url"),
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  stored.clear();
});

describe("Ed25519 offline access tickets using real Node signatures and noble verification", () => {
  it("orders overlapping denial independently of accepted server clock skew", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now - 30000);
    vi.stubEnv("EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY", publicHex);
    const started = getOfflineDenialRevision();
    await recordOfflineDenial(owner);
    expect(await cacheOfflineEntitlement(owner, ticketFor(), started)).toBe(
      false,
    );
    expect(await readOfflineEntitlement(owner)).toBeNull();
  });
  it("accepts a valid server signature over the exact decoded bytes", () => {
    expect(verifyOfflineTicket(ticketFor(), owner, publicHex, now)?.pro).toBe(
      true,
    );
    expect(
      verifyOfflineTicket(ticketFor({ pro: false }), owner, publicHex, now)
        ?.pro,
    ).toBe(false);
  });
  it("rejects payload tampering, unrelated keys and wrong accounts", () => {
    const good = ticketFor();
    const tampered = {
      ...good,
      payload: Buffer.from(
        JSON.stringify({ ...claims, expiresAt: "2099-01-01T00:00:00Z" }),
      ).toString("base64url"),
    };
    expect(verifyOfflineTicket(tampered, owner, publicHex, now)).toBeNull();
    expect(verifyOfflineTicket(good, otherOwner, publicHex, now)).toBeNull();
    expect(verifyOfflineTicket(good, owner, "11".repeat(32), now)).toBeNull();
  });
  it("rejects a signed wrong audience, schema version, or private extra field", () => {
    expect(
      verifyOfflineTicket(
        ticketFor({ aud: "another-app" }),
        owner,
        publicHex,
        now,
      ),
    ).toBeNull();
    expect(
      verifyOfflineTicket(ticketFor({ version: 2 }), owner, publicHex, now),
    ).toBeNull();
    expect(
      verifyOfflineTicket(
        ticketFor({ notes: "private" }),
        owner,
        publicHex,
        now,
      ),
    ).toBeNull();
  });
  it("enforces expiry, maximum lifetime, issue time and rollback floor", () => {
    expect(
      verifyOfflineTicket(
        ticketFor(),
        owner,
        publicHex,
        now + OFFLINE_TICKET_MAX_AGE_MS,
      ),
    ).toBeNull();
    expect(
      verifyOfflineTicket(
        ticketFor({
          expiresAt: new Date(
            now + OFFLINE_TICKET_MAX_AGE_MS + 1,
          ).toISOString(),
        }),
        owner,
        publicHex,
        now,
      ),
    ).toBeNull();
    expect(
      verifyOfflineTicket(ticketFor(), owner, publicHex, now - 61000),
    ).toBeNull();
    expect(
      verifyOfflineTicket(ticketFor(), owner, publicHex, now, now + 61000),
    ).toBeNull();
  });
  it("fails closed when signing configuration or encoding is absent or invalid", () => {
    expect(verifyOfflineTicket(ticketFor(), owner, "", now)).toBeNull();
    expect(
      verifyOfflineTicket(
        { payload: "%%%", signature: "x".repeat(86) },
        owner,
        publicHex,
        now,
      ),
    ).toBeNull();
    expect(
      verifyOfflineTicket({ pro: true }, owner, publicHex, now),
    ).toBeNull();
  });
});
describe("secure signed-ticket cache with mocked SecureStore", () => {
  it("keeps an authoritative denial watermark when an older positive request arrives later", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now + 60000);
    vi.stubEnv("EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY", publicHex);
    await cacheOfflineEntitlement(owner, ticketFor());
    await recordOfflineDenial(owner, claims.verifiedAt);
    expect(await cacheOfflineEntitlement(owner, ticketFor())).toBe(false);
    expect(await readOfflineEntitlement(owner)).toBeNull();
    const newer = ticketFor({
      verifiedAt: new Date(now + 30000).toISOString(),
    });
    expect(await cacheOfflineEntitlement(owner, newer)).toBe(true);
    expect((await readOfflineEntitlement(owner))?.pro).toBe(true);
  });
  it("keeps a newer authoritative denial when an older request finishes later", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now + 60000);
    vi.stubEnv("EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY", publicHex);
    expect(await cacheOfflineEntitlement(owner, ticketFor())).toBe(true);
    expect(
      await cacheOfflineEntitlement(
        owner,
        ticketFor({
          pro: false,
          verifiedAt: new Date(now + 30000).toISOString(),
        }),
      ),
    ).toBe(true);
    expect(await cacheOfflineEntitlement(owner, ticketFor())).toBe(false);
    expect((await readOfflineEntitlement(owner))?.pro).toBe(false);
  });
  it("detects a clock rollback after a valid offline use and clears on logout", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubEnv("EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY", publicHex);
    await cacheOfflineEntitlement(owner, ticketFor());
    vi.setSystemTime(now + 3600000);
    expect((await readOfflineEntitlement(owner))?.pro).toBe(true);
    vi.setSystemTime(now + 120000);
    expect(await readOfflineEntitlement(owner)).toBeNull();
    await clearOfflineEntitlement(owner);
    expect(stored.size).toBe(0);
  });
  it("does not replace a valid ticket with corrupt data or cross-account input", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubEnv("EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY", publicHex);
    await cacheOfflineEntitlement(owner, ticketFor());
    expect(await cacheOfflineEntitlement(owner, { pro: true })).toBe(false);
    expect(await cacheOfflineEntitlement(otherOwner, ticketFor())).toBe(false);
    expect((await readOfflineEntitlement(owner))?.pro).toBe(true);
    expect(await readOfflineEntitlement(otherOwner)).toBeNull();
  });
});
