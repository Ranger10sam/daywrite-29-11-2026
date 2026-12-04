import { Platform } from "react-native";
import { z } from "zod";
export const PlayOfferSchema = z.object({
  id: z.string(),
  productId: z.string(),
  basePlanId: z.string(),
  offerId: z.string().nullable(),
  period: z.enum(["monthly", "yearly"]),
  price: z.string(),
  priceMicros: z.number().int().positive().optional(),
  currency: z.string().optional(),
  description: z.string(),
  trialDescription: z.string().nullable(),
});
export const PlayPurchaseSchema = z.object({
  token: z.string().min(1).max(4096),
  state: z.enum(["purchased", "pending"]),
  accountId: z.string().nullable(),
});
export const playStore = {
  async getOffers() {
    const native = await nativeStore();
    const products = String(
      process.env.EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS ?? "daywrite_pro",
    )
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const plans = String(
      process.env.EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS ?? "monthly,yearly",
    )
      .split(",")
      .map((x) => x.trim());
    return z
      .array(PlayOfferSchema)
      .parse(JSON.parse(await native.playOffers(products)))
      .filter((offer) => plans.includes(offer.basePlanId));
  },
  async purchase(offerId: string, accountId: string) {
    const offer = (await playStore.getOffers()).find((x) => x.id === offerId);
    if (!offer)
      throw new Error("This Google Play offer changed. Refresh the offers.");
    const native = await nativeStore();
    return PlayPurchaseSchema.parse(
      JSON.parse(
        await native.playPurchase(
          offer.productId,
          offer.basePlanId,
          offer.offerId,
          accountId,
        ),
      ),
    );
  },
  async restore() {
    const native = await nativeStore();
    return z
      .array(PlayPurchaseSchema)
      .parse(JSON.parse(await native.playRestore()));
  },
};
async function nativeStore() {
  if (Platform.OS !== "android")
    throw new Error(
      "Real purchases require an Android development or Play build.",
    );
  const { default: native } = await import("../../../modules/daywrite-widgets");
  if (!native?.playOffers || !native.playPurchase || !native.playRestore)
    throw new Error(
      "Rebuild and install the Android client to use direct Google Play Billing.",
    );
  return native;
}
