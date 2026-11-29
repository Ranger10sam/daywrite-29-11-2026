import { AppState, Platform } from "react-native";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { splitSecureValue } from "./chunks";
import { isLocalOnlyDevelopment } from "../../config/development";

// Native sessions never enter SQLite, exports, logs, or analytics. Session-sized
// strings are split because some Android keystores reject values above 2 KB.
const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web")
      return globalThis.sessionStorage?.getItem(key) ?? null;
    const manifest = await SecureStore.getItemAsync(key);
    if (!manifest) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(manifest);
    } catch {
      await SecureStore.deleteItemAsync(key);
      return null;
    }
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("generation" in parsed) ||
      !("count" in parsed)
    )
      return null;
    const { generation, count } = parsed as {
      generation: string;
      count: number;
    };
    if (
      typeof generation !== "string" ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 64
    )
      return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        SecureStore.getItemAsync(`${key}.${generation}.${i}`),
      ),
    );
    return parts.some((part) => part === null) ? null : parts.join("");
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      globalThis.sessionStorage?.setItem(key, value);
      return;
    }
    const parts = splitSecureValue(value);
    const previous = await SecureStore.getItemAsync(key);
    const generation = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const count = parts.length;
    for (let i = 0; i < count; i += 1)
      await SecureStore.setItemAsync(`${key}.${generation}.${i}`, parts[i]!);
    // Commit the pointer last, preserving the previous session on interruption.
    await SecureStore.setItemAsync(key, JSON.stringify({ generation, count }));
    if (previous) {
      try {
        const old = JSON.parse(previous) as {
          generation: string;
          count: number;
        };
        if (Number.isInteger(old.count) && old.count <= 64) {
          await Promise.all(
            Array.from({ length: old.count }, (_, i) =>
              SecureStore.deleteItemAsync(`${key}.${old.generation}.${i}`),
            ),
          );
        }
      } catch {
        /* A corrupt old manifest must not invalidate a committed session. */
      }
    }
  },
  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      globalThis.sessionStorage?.removeItem(key);
      return;
    }
    const manifest = await SecureStore.getItemAsync(key);
    await SecureStore.deleteItemAsync(key);
    if (manifest) {
      try {
        const old = JSON.parse(manifest) as {
          generation: string;
          count: number;
        };
        if (Number.isInteger(old.count) && old.count <= 64)
          await Promise.all(
            Array.from({ length: old.count }, (_, i) =>
              SecureStore.deleteItemAsync(`${key}.${old.generation}.${i}`),
            ),
          );
      } catch {
        /* Invalid metadata is already removed. */
      }
    }
  },
};

let client: SupabaseClient | null | undefined;
export function getSupabase(): SupabaseClient | null {
  if (isLocalOnlyDevelopment()) return null;
  if (client !== undefined) return client;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return (client = null);
  if (
    !/^https:\/\//.test(url) &&
    !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)
  )
    throw new Error("Use an HTTPS Supabase URL.");
  client = createClient(url, key, {
    auth: {
      storage: secureStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  });
  return client;
}
export function requireSupabase(): SupabaseClient {
  const active = getSupabase();
  if (!active)
    throw new Error(
      "Cloud account services are not configured. You can keep using Daywrite on this device.",
    );
  return active;
}
export function startSessionRefresh(): () => void {
  const active = getSupabase();
  if (!active || Platform.OS === "web") return () => undefined;
  if (AppState.currentState === "active") active.auth.startAutoRefresh();
  const listener = AppState.addEventListener("change", (state) =>
    state === "active"
      ? active.auth.startAutoRefresh()
      : active.auth.stopAutoRefresh(),
  );
  return () => {
    listener.remove();
    active.auth.stopAutoRefresh();
  };
}
