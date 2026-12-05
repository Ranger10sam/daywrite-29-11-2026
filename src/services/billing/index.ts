import { Linking } from "react-native";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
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
import { playStore } from "./play";
export interface SubscriptionOffer {
  id: string;
  period: "monthly" | "yearly";
  price: string;
  priceMicros?: number;
  currency?: string;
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
let purchaseQueue: Promise<unknown> = Promise.resolve();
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

function withPurchases<T>(
  operation: (
    ownerId: string,
    generation: number,
    accountId: string,
  ) => Promise<T>,
): Promise<T> {
  const generation = getAccountGeneration();
  const task = purchaseQueue.then(async () => {
    if (isLocalOnlyDevelopment())
      throw new Error(
        "Google Play purchases require a signed-in account and a Play Store build.",
      );
    const account = await getOfflineAccount();
    if (!account || generation !== getAccountGeneration())
      throw new Error("Sign in before purchasing or restoring.");
    const client = requireSupabase();
    const { data: auth, error: authError } = await client.auth.getUser();
    if (
      authError ||
      auth.user?.id !== account.ownerId ||
      !(await stillCurrent(account.ownerId, generation))
    )
      throw new Error("Your account changed. Reopen subscription options.");
    const registration = await client.functions.invoke(
      "register-play-account",
      { body: {} },
    );
    if (registration.error)
      throw new Error(
        "Secure purchase identity is unavailable. Deploy register-play-account and retry.",
      );
    const { accountId } = z
      .object({ accountId: z.string().regex(/^[a-f0-9]{64}$/) })
      .parse(registration.data);
    if (accountId !== bytesToHex(sha256(utf8ToBytes(account.ownerId))))
      throw new Error(
        "Your signed-in purchase identity changed. Reopen subscription options before buying.",
      );
    if (!(await stillCurrent(account.ownerId, generation)))
      throw new Error("Your account changed. Nothing was purchased.");
    return operation(account.ownerId, generation, accountId);
  });
  purchaseQueue = task.catch(() => undefined);
  return task;
}
async function verifyToken(token: string, ownerId: string, generation: number) {
  if (!(await stillCurrent(ownerId, generation)))
    throw new Error(
      "Your account changed. Restore the purchase in the original account.",
    );
  const result = await requireSupabase().functions.invoke(
    "refresh-entitlement",
    { body: { purchaseToken: token } },
  );
  if (result.error)
    throw new Error(
      "The store purchase needs server verification. Your purchase is recoverable: use Restore purchases before buying again.",
    );
}
export const billingService = {
  async getOffers(): Promise<SubscriptionOffer[]> {
    return withPurchases(async (owner, generation) => {
      const offers = await playStore.getOffers();
      if (!(await stillCurrent(owner, generation)))
        throw new Error("Your account changed. Refresh offers.");
      return offers;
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
        .select("active,expires_at,verified_at,environment,provider")
        .eq("owner_id", auth.user.id)
        .maybeSingle();
      if (error) throw error;
      const row = z
        .object({
          active: z.boolean(),
          provider: z.string().default("legacy"),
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
      const active =
        row?.provider === "google_play" &&
        liveServerGrantsPro(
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
    return withPurchases(async (ownerId, generation, accountId) => {
      const owned = await playStore.restore();
      if (
        owned.some((p) => p.state === "purchased" && p.accountId === accountId)
      )
        throw new Error(
          "An existing subscription was found. Restore it or manage your Google Play subscription instead of buying again.",
        );
      if (!(await stillCurrent(ownerId, generation)))
        throw new Error("Your account changed. Nothing was purchased.");
      const purchase = await playStore.purchase(offerId, accountId);
      if (purchase.state === "pending")
        throw new Error(
          "Your purchase is pending Google Play approval. Pro will activate after payment completes and is verified. Do not purchase again.",
        );
      if (purchase.accountId !== accountId)
        throw new Error(
          "The purchase account could not be matched. Restore it in the original DayWrite account.",
        );
      if (!(await stillCurrent(ownerId, generation))) return free(ownerId);
      await verifyToken(purchase.token, ownerId, generation);
      return (await stillCurrent(ownerId, generation))
        ? billingService.refreshEntitlement()
        : free(ownerId);
    });
  },
  async restore(): Promise<VerifiedEntitlement> {
    return withPurchases(async (ownerId, generation, accountId) => {
      const purchases = await playStore.restore();
      for (const p of purchases) {
        if (!(await stillCurrent(ownerId, generation))) return free(ownerId);
        if (p.state === "purchased" && p.accountId === accountId)
          await verifyToken(p.token, ownerId, generation);
      }
      if (
        purchases.some(
          (p) => p.state === "purchased" && p.accountId !== accountId,
        )
      )
        throw new Error(
          "A purchase belongs to another DayWrite account. Sign in to the purchasing account to restore it.",
        );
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
