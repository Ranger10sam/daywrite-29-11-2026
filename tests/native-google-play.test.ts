import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { playStore } from "../src/services/billing/play";
const native = vi.hoisted(() => ({
  playOffers: vi.fn(),
  playPurchase: vi.fn(),
  playRestore: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("../modules/daywrite-widgets", () => ({ default: native }));
const offer = {
  id: "daywrite_pro|monthly|trial",
  productId: "daywrite_pro",
  basePlanId: "monthly",
  offerId: "trial",
  period: "monthly",
  price: "₹299.00",
  description: "Google-provided offer",
  trialDescription: "1 week free; then ₹299.00 every 1 month until cancelled",
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS", "daywrite_pro");
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS", "monthly,yearly");
  native.playOffers.mockResolvedValue(JSON.stringify([offer]));
});
afterEach(() => vi.unstubAllEnvs());
it("uses real store prices and filters unconfigured base plans before a purchase can be shown", async () => {
  native.playOffers.mockResolvedValue(
    JSON.stringify([
      offer,
      { ...offer, id: "other", basePlanId: "unconfigured" },
    ]),
  );
  expect(await playStore.getOffers()).toEqual([offer]);
  expect(native.playOffers).toHaveBeenCalledWith(["daywrite_pro"]);
  expect(native.playPurchase).not.toHaveBeenCalled();
});
it("launches only the freshly resolved Google product/base-plan/offer with bound account", async () => {
  native.playPurchase.mockResolvedValue(
    JSON.stringify({
      token: "test-token",
      state: "purchased",
      accountId: "a".repeat(64),
    }),
  );
  await playStore.purchase(offer.id, "a".repeat(64));
  expect(native.playPurchase).toHaveBeenCalledWith(
    "daywrite_pro",
    "monthly",
    "trial",
    "a".repeat(64),
  );
});
it("refuses a stale offer before launching billing", async () => {
  await expect(playStore.purchase("obsolete", "a".repeat(64))).rejects.toThrow(
    /changed/,
  );
  expect(native.playPurchase).not.toHaveBeenCalled();
});
it("keeps pending and purchased restore states distinct", async () => {
  native.playRestore.mockResolvedValue(
    JSON.stringify([
      { token: "pending-token", state: "pending", accountId: "a".repeat(64) },
      { token: "paid-token", state: "purchased", accountId: "a".repeat(64) },
    ]),
  );
  const result = await playStore.restore();
  expect(result.map((p) => p.state)).toEqual(["pending", "purchased"]);
});
