import { Linking, Platform } from "react-native";
import { isLocalOnlyDevelopment } from "../../config/development";
import { z } from "zod";
import { requireSupabase } from "../auth/client";
import { liveServerGrantsPro } from "./entitlements";
import { getAccountGeneration, getOfflineAccount } from "../auth/context";
import {
  cacheOfflineEntitlement,
  recordOfflineDenial,
  hasNewerOfflineDenial,
  readOfflineEntitlement,
  getOfflineDenialRevision,
} from "./offlineCache";

export interface SubscriptionOffer {
  id: string;
  period: "monthly" | "yearly";
  price: string;
  description: string;
  trialDescription: string | null;
}
export interface VerifiedEntitlement {
  ownerId: string | null;
  isPro: boolean;
  expiresAt: string | null;
  verifiedAt: string;
  source: "server" | "unavailable";
}
const free = (ownerId: string | null = null): VerifiedEntitlement => ({
  ownerId,
  isPro: false,
  expiresAt: null,
  verifiedAt: new Date().toISOString(),
  source: "unavailable",
});
let configuredUser: string | null = null;
let purchaseQueue: Promise<unknown> = Promise.resolve();
type PurchasesSDK = typeof import("react-native-purchases").default;
async function stillCurrent(
  ownerId: string,
  generation: number,
): Promise<boolean> {
  return (
    getAccountGeneration() === generation &&
    (await getOfflineAccount())?.ownerId === ownerId &&
    getAccountGeneration() === generation
  );
}
async function offlineEntitlement(
  ownerId: string,
  generation: number,
  startedDenialRevision: number,
): Promise<VerifiedEntitlement> {
  try {
    if (!(await stillCurrent(ownerId, generation))) return free();
    if (getOfflineDenialRevision(ownerId) > startedDenialRevision)
      return free(ownerId);
    const claims = await readOfflineEntitlement(ownerId).catch(() => null);
    if (!(await stillCurrent(ownerId, generation))) return free();
    if (getOfflineDenialRevision(ownerId) > startedDenialRevision)
      return free(ownerId);
    return claims
      ? {
          ownerId,
          isPro: claims.pro,
          expiresAt: claims.expiresAt,
          verifiedAt: claims.verifiedAt,
          source: "server",
        }
      : free(ownerId);
  } catch {
    return free(ownerId);
  }
}
function definitiveAuthDenial(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as {
    status?: unknown;
    code?: unknown;
    context?: { status?: unknown };
  };
  return (
    [401, 403].includes(Number(record.status ?? record.context?.status)) ||
    ["PGRST301", "PGRST302", "PGRST303", "42501"].includes(
      String(record.code ?? ""),
    )
  );
}
async function purchases(ownerId: string, generation: number) {
  if (Platform.OS !== "android")
    throw new Error(
      "Subscriptions are available in the Android development or Play build.",
    );
  const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
  if (!apiKey || apiKey.startsWith("test_"))
    throw new Error("Google Play subscriptions have not been configured.");
  const { data } = await requireSupabase().auth.getUser();
  if (
    !data.user ||
    data.user.id !== ownerId ||
    !(await stillCurrent(ownerId, generation))
  )
    throw new Error(
      "Sign in before purchasing so your subscription can be restored securely.",
    );
  const { default: Purchases } = await import("react-native-purchases");
  if (!(await stillCurrent(ownerId, generation)))
    throw new Error("Your account changed. Open subscription options again.");
  if (!configuredUser) {
    Purchases.configure({ apiKey, appUserID: data.user.id });
    configuredUser = data.user.id;
  } else if (configuredUser !== data.user.id) {
    await Purchases.logIn(data.user.id);
    configuredUser = data.user.id;
  }
  return Purchases;
}
function withPurchases<T>(
  operation: (
    sdk: PurchasesSDK,
    ownerId: string,
    generation: number,
  ) => Promise<T>,
): Promise<T> {
  const generation = getAccountGeneration();
  const task = purchaseQueue.then(async () => {
    const account = await getOfflineAccount();
    if (!account || generation !== getAccountGeneration())
      throw new Error(
        "Sign in to the account you want to use for this subscription.",
      );
    const sdk = await purchases(account.ownerId, generation);
    return operation(sdk, account.ownerId, generation);
  });
  purchaseQueue = task.catch(() => undefined);
  return task;
}
export const billingService = {
  async getOffers(): Promise<SubscriptionOffer[]> {
    return withPurchases(async (Purchases, ownerId, generation) => {
      const offerings = await Purchases.getOfferings();
      if (!(await stillCurrent(ownerId, generation)))
        throw new Error("Your account changed. Refresh subscription options.");
      return (offerings.current?.availablePackages ?? [])
        .flatMap<SubscriptionOffer>((pack) => {
          const period =
            pack.packageType === "MONTHLY"
              ? "monthly"
              : pack.packageType === "ANNUAL"
                ? "yearly"
                : null;
          if (!period) return [];
          // An Android free phase is advertised only when returned as applicable by Play.
          const options = pack.product.defaultOption;
          const phase = options?.freePhase;
          const trialDescription = phase
            ? `${phase.billingPeriod.value} ${phase.billingPeriod.unit.toLowerCase()} free trial, then ${pack.product.priceString}/${period === "monthly" ? "month" : "year"}`
            : null;
          return [
            {
              id: pack.identifier,
              period,
              price: pack.product.priceString,
              description: pack.product.description,
              trialDescription,
            },
          ];
        })
        .filter(
          (offer, index, all) =>
            all.findIndex((other) => other.period === offer.period) === index,
        );
    });
  },
  async refreshEntitlement(): Promise<VerifiedEntitlement> {
    if (isLocalOnlyDevelopment()) return free();
    const startedDenialRevision = getOfflineDenialRevision();
    let ownerId: string | undefined;
    let generation = getAccountGeneration();
    try {
      const client = requireSupabase();
      const { data: local } = await client.auth.getSession();
      ownerId = local.session?.user.id ?? (await getOfflineAccount())?.ownerId;
      if (!ownerId) return free();
      generation = getAccountGeneration();
      if (!(await stillCurrent(ownerId, generation))) return free();
      if (!local.session)
        return offlineEntitlement(ownerId, generation, startedDenialRevision);
      const { data: auth, error: authError } = await client.auth.getUser();
      if (!(await stillCurrent(ownerId, generation))) return free();
      if (
        definitiveAuthDenial(authError) ||
        (auth.user && auth.user.id !== ownerId)
      ) {
        await recordOfflineDenial(ownerId).catch(() => undefined);
        return free(ownerId);
      }
      if (authError || !auth.user)
        throw new Error("Live account verification is unavailable.");
      // Refresh authoritative provider state after purchase/restore. Offline
      // fallback still reads only the RLS-protected server entitlement record.
      const refreshed = await client.functions
        .invoke("refresh-entitlement", { body: {} })
        .catch(() => null);
      const { data, error } = await client
        .from("user_entitlements")
        .select("active,expires_at,verified_at,environment")
        .eq("owner_id", auth.user.id)
        .maybeSingle();
      if (error) throw error;
      const row = z
        .object({
          active: z.boolean(),
          expires_at: z.string().nullable(),
          verified_at: z.string(),
          environment: z.enum(["PRODUCTION", "SANDBOX"]),
        })
        .nullable()
        .parse(data);
      const policy = await Promise.resolve(
        client.rpc("current_pro_access"),
      ).catch(() => ({ data: null, error: true }));
      if (policy.error && definitiveAuthDenial(policy.error))
        throw policy.error;
      const active = liveServerGrantsPro(
        row,
        typeof policy.data === "boolean" ? policy.data : null,
      );
      if (!(await stillCurrent(ownerId, generation))) return free();
      if (getOfflineDenialRevision(ownerId) > startedDenialRevision)
        return free(ownerId);
      if (!active || row?.environment === "SANDBOX") {
        const denial = recordOfflineDenial(ownerId, row?.verified_at);
        const ownRevision = getOfflineDenialRevision(ownerId);
        await denial.catch(() => {});
        const current = await stillCurrent(ownerId, generation);
        return {
          ownerId,
          isPro:
            active &&
            current &&
            getOfflineDenialRevision(ownerId) === ownRevision,
          expiresAt: row?.expires_at ?? null,
          verifiedAt: row?.verified_at ?? new Date().toISOString(),
          source: "server",
        };
      }
      if (
        refreshed &&
        !refreshed.error &&
        refreshed.data &&
        typeof refreshed.data === "object" &&
        "offlineTicket" in refreshed.data
      ) {
        await cacheOfflineEntitlement(
          ownerId,
          refreshed.data.offlineTicket,
          startedDenialRevision,
        ).catch(() => false);
      }
      if (!(await stillCurrent(ownerId, generation))) return free();
      if (getOfflineDenialRevision(ownerId) > startedDenialRevision)
        return free(ownerId);
      const superseded =
        active &&
        row?.environment === "PRODUCTION" &&
        (await hasNewerOfflineDenial(ownerId, row.verified_at).catch(
          () => true,
        ));
      if (getAccountGeneration() !== generation) return free();
      if (getOfflineDenialRevision(ownerId) > startedDenialRevision)
        return free(ownerId);
      return {
        ownerId,
        isPro: active && !superseded,
        expiresAt: row?.expires_at ?? null,
        verifiedAt: row?.verified_at ?? new Date().toISOString(),
        source: "server",
      };
    } catch (error) {
      ownerId ??= (await getOfflineAccount().catch(() => null))?.ownerId;
      if (ownerId && definitiveAuthDenial(error)) {
        await recordOfflineDenial(ownerId).catch(() => {});
        return free(ownerId);
      }
      if (ownerId)
        return offlineEntitlement(ownerId, generation, startedDenialRevision);
      return free();
    }
  },
  async purchase(offerId: string): Promise<VerifiedEntitlement> {
    return withPurchases(async (Purchases, ownerId, generation) => {
      const packages =
        (await Purchases.getOfferings()).current?.availablePackages ?? [];
      const pack = packages.find(
        (item) =>
          item.identifier === offerId &&
          ["MONTHLY", "ANNUAL"].includes(item.packageType),
      );
      if (!pack)
        throw new Error(
          "This subscription offer has changed. Please refresh the options.",
        );
      if (!(await stillCurrent(ownerId, generation)))
        throw new Error(
          "Your account changed before the purchase. Nothing was purchased.",
        );
      await Purchases.purchasePackage(pack);
      // RevenueCat acknowledges the Play purchase. A callback is never authority
      // for Pro: the authenticated server row is written by verified webhooks.
      return (await stillCurrent(ownerId, generation))
        ? billingService.refreshEntitlement()
        : free(ownerId);
    });
  },
  async restore(): Promise<VerifiedEntitlement> {
    return withPurchases(async (Purchases, ownerId, generation) => {
      if (!(await stillCurrent(ownerId, generation)))
        throw new Error(
          "Your account changed before restore. Please try again.",
        );
      await Purchases.restorePurchases();
      return (await stillCurrent(ownerId, generation))
        ? billingService.refreshEntitlement()
        : free(ownerId);
    });
  },
  async manageSubscription(): Promise<void> {
    await Linking.openURL(
      "https://play.google.com/store/account/subscriptions?package=com.ranger10sam.daywritemobile",
    );
  },
};

export const mockBillingAdapter = {
  async getOffers(): Promise<SubscriptionOffer[]> {
    if (!__DEV__ || process.env.EXPO_PUBLIC_BILLING_MODE !== "mock")
      throw new Error(
        "Mock billing is restricted to explicit development mode.",
      );
    return [
      {
        id: "mock-monthly",
        period: "monthly",
        price: "Development preview",
        description: "No purchase is made.",
        trialDescription: null,
      },
      {
        id: "mock-yearly",
        period: "yearly",
        price: "Development preview",
        description: "No purchase is made.",
        trialDescription: null,
      },
    ];
  },
  async purchase(): Promise<VerifiedEntitlement> {
    if (!__DEV__) throw new Error("Mock billing is unavailable.");
    return free();
  },
  async restore(): Promise<VerifiedEntitlement> {
    return free();
  },
};
