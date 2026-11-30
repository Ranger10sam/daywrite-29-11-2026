import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { billingService } from "../src/services/billing";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
const hash = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));

const mocks = vi.hoisted(() => ({
  row: {
    active: false,
    provider: "google_play",
    expires_at: "2099-01-01T00:00:00Z",
    verified_at: new Date().toISOString(),
    environment: "PRODUCTION",
  },
  policy: false,
  owner: "37f69ed2-66ab-47a7-9a4d-8895d88d9020" as string | null,
  serverOwner: "37f69ed2-66ab-47a7-9a4d-8895d88d9020",
  registrationOwner: null as string | null,
  generation: 0,
  authStatus: 0,
  switchDuringRefresh: false,
  denied: false,
  denialRevision: 0,
  rowError: null as { code?: string; status?: number } | null,
  rowGate: null as null | Promise<void>,
  rowEntered: false,
  policyError: null as { code: string } | null,
  newerGate: null as null | Promise<void>,
  newerEntered: false,
  sdkEvents: [] as string[],
  sdk: {
    getOffers: vi.fn(async () => {
      mocks.sdkEvents.push("offers:" + mocks.owner);
      return [
        {
          id: "monthly",
          productId: "daywrite_pro",
          basePlanId: "monthly",
          offerId: null,
          period: "monthly",
          price: "$3.99",
          description: "Mock Play offer",
          trialDescription: null,
        },
      ];
    }),
    purchase: vi.fn(async (_offer: string, accountId: string) => ({
      token: "mock-token",
      state: "purchased",
      accountId,
    })),
    restore: vi.fn(async () => []),
  },
  cache: vi.fn(async () => true),
  clear: vi.fn(async () => undefined),
  deny: vi.fn(async () => {
    mocks.denialRevision++;
  }),
  read: vi.fn(async () => ({
    pro: true,
    expiresAt: "2099-01-01T00:00:00Z",
    verifiedAt: new Date().toISOString(),
  })),
}));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  Linking: { openURL: vi.fn() },
}));
vi.mock("../src/services/billing/play", () => ({ playStore: mocks.sdk }));
vi.mock("../src/services/auth/context", () => ({
  getOfflineAccount: vi.fn(async () =>
    mocks.owner ? { ownerId: mocks.owner } : null,
  ),
  getAccountGeneration: () => mocks.generation,
}));
vi.mock("../src/services/billing/offlineCache", () => ({
  cacheOfflineEntitlement: mocks.cache,
  clearOfflineEntitlement: mocks.clear,
  recordOfflineDenial: mocks.deny,
  hasNewerOfflineDenial: async () => {
    mocks.newerEntered = true;
    if (mocks.newerGate) await mocks.newerGate;
    return mocks.denied;
  },
  readOfflineEntitlement: mocks.read,
  getOfflineDenialRevision: () => mocks.denialRevision,
}));
vi.mock("../src/services/auth/client", () => ({
  requireSupabase: () => ({
    auth: {
      getSession: async () => ({
        data: {
          session: { user: { id: "37f69ed2-66ab-47a7-9a4d-8895d88d9020" } },
        },
      }),
      getUser: async () => ({
        data: { user: mocks.authStatus ? null : { id: mocks.serverOwner } },
        error: mocks.authStatus ? { status: mocks.authStatus } : null,
      }),
    },
    functions: {
      invoke: async (endpoint: string) => {
        if (endpoint === "register-play-account")
          return {
            data: {
              accountId: hash(mocks.registrationOwner ?? mocks.serverOwner),
            },
            error: null,
          };
        if (mocks.switchDuringRefresh) {
          mocks.owner = "192253b8-4919-44c5-9373-2c365c8ad177";
          mocks.generation += 1;
        }
        return {
          data: {
            offlineTicket: { payload: "optional", signature: "optional" },
          },
          error: null,
        };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            const row = { ...mocks.row };
            mocks.rowEntered = true;
            if (mocks.rowGate) await mocks.rowGate;
            return { data: row, error: mocks.rowError };
          },
        }),
      }),
    }),
    rpc: () =>
      Promise.resolve({ data: mocks.policy, error: mocks.policyError }),
  }),
}));

describe("live billing adapter with mocked authenticated server SDK", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cache.mockReset().mockResolvedValue(true);
    mocks.row.active = false;
    mocks.row.provider = "google_play";
    mocks.row.environment = "PRODUCTION";
    mocks.policy = false;
    mocks.owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020";
    mocks.serverOwner = mocks.owner;
    mocks.registrationOwner = null;
    mocks.generation = 0;
    mocks.authStatus = 0;
    mocks.switchDuringRefresh = false;
    mocks.denied = false;
    mocks.denialRevision = 0;
    mocks.rowError = null;
    mocks.rowGate = null;
    mocks.rowEntered = false;
    mocks.policyError = null;
    mocks.newerGate = null;
    mocks.newerEntered = false;
  });
  it.each(["PGRST301", "PGRST302", "PGRST303", "42501"])(
    "denies definitive database authentication error %s rather than cached Pro",
    async (code) => {
      mocks.rowError = { code };
      expect((await billingService.refreshEntitlement()).isPro).toBe(false);
      expect(mocks.deny).toHaveBeenCalled();
      expect(mocks.read).not.toHaveBeenCalled();
    },
  );
  it("does not let a delayed positive refresh outrank a later denial when the device clock is slow", async () => {
    mocks.row.active = true;
    mocks.policy = true;
    mocks.row.verified_at = new Date(Date.now() + 30000).toISOString();
    let release!: () => void;
    mocks.rowGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const positive = billingService.refreshEntitlement();
    await vi.waitFor(() => expect(mocks.rowEntered).toBe(true));
    mocks.authStatus = 403;
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
    mocks.authStatus = 0;
    release();
    expect((await positive).isPro).toBe(false);
    expect(mocks.cache).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("treats an explicit policy JWT denial as authoritative instead of falling back", async () => {
    mocks.row.active = true;
    mocks.policy = true;
    mocks.policyError = { code: "PGRST301" };
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
    expect(mocks.deny).toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("never caches an optional ticket before checking authoritative denial", async () => {
    const result = await billingService.refreshEntitlement();
    expect(result.isPro).toBe(false);
    expect(result.source).toBe("server");
    expect(mocks.deny).toHaveBeenCalled();
    expect(mocks.cache).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("does not let optional cache storage failure block a valid live entitlement", async () => {
    mocks.row.active = true;
    mocks.policy = true;
    mocks.cache.mockRejectedValueOnce(new Error("Secure storage unavailable"));
    const result = await billingService.refreshEntitlement();
    expect(result.isPro).toBe(true);
    expect(result.ownerId).toBe(mocks.owner);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("denies definitive auth rejection and a different authenticated owner instead of using a cached Pro ticket", async () => {
    mocks.authStatus = 403;
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
    expect(mocks.deny).toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.authStatus = 0;
    mocks.serverOwner = "192253b8-4919-44c5-9373-2c365c8ad177";
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("rejects an in-flight response after switching account generation", async () => {
    mocks.row.active = true;
    mocks.policy = true;
    mocks.switchDuringRefresh = true;
    const result = await billingService.refreshEntitlement();
    expect(result.isPro).toBe(false);
    expect(result.ownerId).toBeNull();
    expect(mocks.cache).not.toHaveBeenCalled();
  });
  it("does not regrant from an older live response after a newer denial", async () => {
    mocks.row.active = true;
    mocks.policy = true;
    mocks.denied = true;
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
  });
  it("rechecks denial ordering after the last asynchronous cache read", async () => {
    mocks.row.active = true;
    mocks.policy = true;
    let release!: () => void;
    mocks.newerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const positive = billingService.refreshEntitlement();
    await vi.waitFor(() => expect(mocks.newerEntered).toBe(true));
    mocks.authStatus = 403;
    await billingService.refreshEntitlement();
    mocks.authStatus = 0;
    release();
    expect((await positive).isPro).toBe(false);
  });
  it("pins Google purchase identity through account switching and serializes store operations", async () => {
    let release!: () => void, entered!: () => void;
    const blocked = new Promise<void>((resolve) => (release = resolve));
    const started = new Promise<void>((resolve) => (entered = resolve));
    mocks.sdk.purchase.mockImplementationOnce(async (_offer, accountId) => {
      mocks.sdkEvents.push("purchase:start");
      entered();
      await blocked;
      mocks.sdkEvents.push("purchase:end");
      return { token: "mock-token", state: "purchased", accountId };
    });
    const buying = billingService.purchase("monthly");
    await started;
    const approved = mocks.owner;
    mocks.owner = "192253b8-4919-44c5-9373-2c365c8ad177";
    mocks.serverOwner = mocks.owner;
    mocks.generation++;
    const next = billingService.getOffers();
    await Promise.resolve();
    expect(mocks.sdkEvents).not.toContain("offers:" + mocks.owner);
    release();
    const result = await buying;
    expect(result.ownerId).toBe(approved);
    expect(result.isPro).toBe(false);
    await next;
    expect(mocks.sdk.purchase).toHaveBeenCalledWith("monthly", hash(approved!));
    expect(mocks.sdkEvents.indexOf("offers:" + mocks.owner)).toBeGreaterThan(
      mocks.sdkEvents.indexOf("purchase:end"),
    );
  });
  it("denies a valid-looking row when authenticated server policy denies access", async () => {
    mocks.row.active = true;
    mocks.policy = false;
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("rejects old intermediary provenance even when an old row is active", async () => {
    mocks.row.active = true;
    mocks.row.provider = "revenuecat";
    mocks.policy = true;
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
    mocks.row.provider = "google_play";
  });
  it("keeps pending purchases locked and recoverable", async () => {
    mocks.sdk.purchase.mockResolvedValueOnce({
      token: "pending-token",
      state: "pending",
      accountId: hash(mocks.owner!),
    });
    await expect(billingService.purchase("monthly")).rejects.toThrow(/pending/);
    expect(mocks.cache).not.toHaveBeenCalled();
  });
  it("permits a genuine sandbox purchase only through explicit server development policy", async () => {
    mocks.row.active = true;
    mocks.row.environment = "SANDBOX";
    mocks.policy = true;
    expect((await billingService.refreshEntitlement()).isPro).toBe(true);
    mocks.policy = false;
    expect((await billingService.refreshEntitlement()).isPro).toBe(false);
  });
  it("rejects a registration response for another account before opening Play", async () => {
    mocks.registrationOwner = "192253b8-4919-44c5-9373-2c365c8ad177";
    await expect(billingService.purchase("monthly")).rejects.toThrow(
      /identity changed/,
    );
    expect(mocks.sdk.purchase).not.toHaveBeenCalled();
  });
});
