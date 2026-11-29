import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import type { Session } from "@supabase/supabase-js";
import { clearOfflineEntitlement } from "../billing/offlineCache";

const KEY = "daywrite.authenticated-account.v1";
const accountSchema = z
  .object({
    ownerId: z.uuid(),
    email: z.string().max(320),
    lastAuthenticatedAt: z.string().datetime(),
  })
  .strict();
export type OfflineAccount = z.infer<typeof accountSchema>;
let writes: Promise<unknown> = Promise.resolve();
let currentOwner: string | null | undefined;
let generation = 0;
export function getAccountGeneration(): number {
  return generation;
}
async function readAccount(): Promise<OfflineAccount | null> {
  const value =
    Platform.OS === "web"
      ? globalThis.sessionStorage?.getItem(KEY)
      : await SecureStore.getItemAsync(KEY);
  if (!value) return null;
  try {
    return accountSchema.parse(JSON.parse(value));
  } catch {
    return null;
  }
}
export async function getOfflineAccount(): Promise<OfflineAccount | null> {
  await writes;
  const account = await readAccount();
  if (currentOwner === undefined) currentOwner = account?.ownerId ?? null;
  return currentOwner === account?.ownerId ? account : null;
}
export function rememberAccount(session: Session): Promise<void> {
  const value = JSON.stringify(
    accountSchema.parse({
      ownerId: session.user.id,
      email: session.user.email ?? "",
      lastAuthenticatedAt: new Date().toISOString(),
    }),
  );
  if (currentOwner !== session.user.id) {
    currentOwner = session.user.id;
    generation += 1;
  }
  const requestedGeneration = generation;
  const task = writes.then(async () => {
    if (requestedGeneration !== generation || currentOwner !== session.user.id)
      return;
    const previous = await readAccount();
    if (previous && previous.ownerId !== session.user.id)
      await clearOfflineEntitlement(previous.ownerId);
    if (requestedGeneration !== generation || currentOwner !== session.user.id)
      return;
    if (Platform.OS === "web") globalThis.sessionStorage?.setItem(KEY, value);
    else await SecureStore.setItemAsync(KEY, value);
  });
  writes = task.catch(() => undefined);
  return task;
}
export function forgetAccount(): Promise<void> {
  currentOwner = null;
  const requestedGeneration = ++generation;
  const task = writes.then(async () => {
    if (requestedGeneration !== generation) return;
    const previous = await readAccount();
    if (previous) await clearOfflineEntitlement(previous.ownerId);
    if (requestedGeneration !== generation) return;
    if (Platform.OS === "web") globalThis.sessionStorage?.removeItem(KEY);
    else await SecureStore.deleteItemAsync(KEY);
  });
  writes = task.catch(() => undefined);
  return task;
}
