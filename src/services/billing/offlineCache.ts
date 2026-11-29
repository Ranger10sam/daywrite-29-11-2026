import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import {
  offlineTicketSchema,
  verifyOfflineTicket,
  type OfflineClaims,
  type OfflineTicket,
} from "./offlineTicket";

const cacheSchema = z
  .object({
    ticket: offlineTicketSchema.nullable(),
    lastSeen: z.number().finite().nonnegative(),
    latestVerifiedAt: z.number().finite().nonnegative(),
    denied: z.boolean().default(false),
  })
  .strict();
const keyFor = (ownerId: string) =>
  `daywrite.offline-entitlement.${z.uuid().parse(ownerId)}`;
let writes: Promise<unknown> = Promise.resolve();
let denialSequence = 0;
const ownerDenials = new Map<string, number>();
export function getOfflineDenialRevision(ownerId?: string): number {
  return ownerId ? (ownerDenials.get(ownerId) ?? 0) : denialSequence;
}
async function read(ownerId: string) {
  const value =
    Platform.OS === "web"
      ? globalThis.sessionStorage?.getItem(keyFor(ownerId))
      : await SecureStore.getItemAsync(keyFor(ownerId));
  if (!value) return null;
  try {
    return cacheSchema.parse(JSON.parse(value));
  } catch {
    return null;
  }
}
async function write(ownerId: string, value: string) {
  if (Platform.OS === "web")
    globalThis.sessionStorage?.setItem(keyFor(ownerId), value);
  else await SecureStore.setItemAsync(keyFor(ownerId), value);
}
export async function readOfflineEntitlement(
  ownerId: string,
): Promise<OfflineClaims | null> {
  const task = writes.then(async () => {
    const cached = await read(ownerId);
    if (!cached?.ticket) return null;
    const now = Date.now();
    const claims = verifyOfflineTicket(
      cached.ticket,
      ownerId,
      process.env.EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY ?? "",
      now,
      cached.lastSeen,
    );
    if (claims && !(cached.denied && claims.pro)) {
      await write(
        ownerId,
        JSON.stringify({ ...cached, lastSeen: Math.max(cached.lastSeen, now) }),
      );
    }
    return cached.denied && claims?.pro ? null : claims;
  });
  writes = task.catch(() => undefined);
  return task;
}
export async function cacheOfflineEntitlement(
  ownerId: string,
  input: unknown,
  startedDenialRevision = getOfflineDenialRevision(),
): Promise<boolean> {
  const publicKey = process.env.EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY ?? "";
  const ticket = offlineTicketSchema.safeParse(input);
  if (!ticket.success) return false;
  const task = writes.then(async () => {
    const old = await read(ownerId);
    const now = Date.now();
    const claims = verifyOfflineTicket(
      ticket.data,
      ownerId,
      publicKey,
      now,
      old?.lastSeen ?? 0,
    );
    if (
      !claims ||
      getOfflineDenialRevision(ownerId) > startedDenialRevision ||
      (old &&
        (Date.parse(claims.verifiedAt) < old.latestVerifiedAt ||
          (old.denied &&
            claims.pro &&
            Date.parse(claims.verifiedAt) === old.latestVerifiedAt)))
    )
      return false;
    await write(
      ownerId,
      JSON.stringify({
        ticket: ticket.data as OfflineTicket,
        lastSeen: Math.max(now, old?.lastSeen ?? 0),
        latestVerifiedAt: Date.parse(claims.verifiedAt),
        denied: !claims.pro,
      }),
    );
    return true;
  });
  writes = task.catch(() => undefined);
  return task;
}
export async function recordOfflineDenial(
  ownerId: string,
  verifiedAt?: string,
): Promise<void> {
  ownerDenials.set(ownerId, ++denialSequence);
  const task = writes.then(async () => {
    const old = await read(ownerId);
    const now = Date.now();
    const timestamp = verifiedAt ? Date.parse(verifiedAt) : now;
    await write(
      ownerId,
      JSON.stringify({
        ticket: null,
        denied: true,
        lastSeen: Math.max(now, old?.lastSeen ?? 0),
        latestVerifiedAt: Math.max(
          old?.latestVerifiedAt ?? 0,
          Number.isFinite(timestamp) ? timestamp : now,
        ),
      }),
    );
  });
  writes = task.catch(() => undefined);
  await task;
}
export async function clearOfflineEntitlement(ownerId: string): Promise<void> {
  const task = writes.then(async () => {
    if (Platform.OS === "web")
      globalThis.sessionStorage?.removeItem(keyFor(ownerId));
    else await SecureStore.deleteItemAsync(keyFor(ownerId));
  });
  writes = task.catch(() => undefined);
  await task;
}
export async function hasNewerOfflineDenial(
  ownerId: string,
  verifiedAt: string,
): Promise<boolean> {
  await writes;
  const cached = await read(ownerId);
  return Boolean(
    cached?.denied && cached.latestVerifiedAt >= Date.parse(verifiedAt),
  );
}
