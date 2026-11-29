import { describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";

const mocks = vi.hoisted(() => ({
  values: new Map<string, string>(),
  get: vi.fn(
    async (key: string): Promise<string | null> =>
      mocks.values.get(key) ?? null,
  ),
  clearTicket: vi.fn(async (_ownerId: string) => undefined),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: mocks.get,
  setItemAsync: async (key: string, value: string) => {
    mocks.values.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mocks.values.delete(key);
  },
}));
vi.mock("../src/services/billing/offlineCache", () => ({
  clearOfflineEntitlement: mocks.clearTicket,
}));
const accountA = {
  user: { id: "37f69ed2-66ab-47a7-9a4d-8895d88d9020", email: "a@example.test" },
} as Session;
const accountB = {
  user: { id: "192253b8-4919-44c5-9373-2c365c8ad177", email: "b@example.test" },
} as Session;
describe("serialized secure account identity transitions", () => {
  it("does not let an earlier sign-in write restore context after logout", async () => {
    vi.resetModules();
    mocks.values.clear();
    const context = await import("../src/services/auth/context");
    await context.rememberAccount(accountA);
    let release!: () => void;
    let entered!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    mocks.get.mockImplementationOnce(async (key) => {
      entered();
      await blocked;
      return mocks.values.get(key) ?? null;
    });
    const switching = context.rememberAccount(accountB);
    await started;
    const logout = context.forgetAccount();
    release();
    await Promise.all([switching, logout]);
    expect(await context.getOfflineAccount()).toBeNull();
    expect(mocks.clearTicket).toHaveBeenCalledWith(accountA.user.id);
  });
  it("does not let an earlier logout erase a later signed-in owner's context", async () => {
    vi.resetModules();
    mocks.values.clear();
    const context = await import("../src/services/auth/context");
    await context.rememberAccount(accountA);
    let release!: () => void;
    let entered!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    mocks.get.mockImplementationOnce(async (key) => {
      entered();
      await blocked;
      return mocks.values.get(key) ?? null;
    });
    const logout = context.forgetAccount();
    await started;
    const login = context.rememberAccount(accountB);
    release();
    await Promise.all([logout, login]);
    expect((await context.getOfflineAccount())?.ownerId).toBe(accountB.user.id);
  });
});
