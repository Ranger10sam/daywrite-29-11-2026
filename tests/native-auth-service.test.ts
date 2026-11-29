import { beforeEach, describe, expect, it, vi } from "vitest";
import { authService } from "../src/services/auth";

const state = vi.hoisted(() => {
  const a = {
    user: {
      id: "37f69ed2-66ab-47a7-9a4d-8895d88d9020",
      email: "a@example.test",
    },
    access_token: "approved-a-token",
  };
  const b = {
    user: {
      id: "192253b8-4919-44c5-9373-2c365c8ad177",
      email: "b@example.test",
    },
    access_token: "b-token",
  };
  return {
    a,
    b,
    session: a as typeof a | null,
    owner: a.user.id as string | null,
    generation: 0,
    signIn: vi.fn(),
    signOut: vi.fn(),
    update: vi.fn(),
    invoke: vi.fn(),
  };
});
vi.mock("../src/services/auth/context", () => ({
  getAccountGeneration: () => state.generation,
  getOfflineAccount: async () =>
    state.owner ? { ownerId: state.owner } : null,
  rememberAccount: async (session: typeof state.a) => {
    if (state.owner !== session.user.id) state.generation++;
    state.owner = session.user.id;
  },
  forgetAccount: async () => {
    state.owner = null;
    state.generation++;
  },
}));
vi.mock("../src/services/auth/client", () => ({
  getSupabase: () => null,
  startSessionRefresh: () => () => {},
  requireSupabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: state.session } }),
      signInWithPassword: state.signIn,
      signOut: state.signOut,
      updateUser: state.update,
    },
    functions: { invoke: state.invoke },
  }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  state.owner = state.a.user.id;
  state.session = state.a;
  state.generation = 0;
  state.signOut.mockResolvedValue({ error: null });
  state.update.mockResolvedValue({ error: null });
  state.invoke.mockResolvedValue({ error: null });
  state.signIn.mockImplementation(async () => {
    state.session = state.b;
    return { data: { session: state.b }, error: null };
  });
});
describe("account-approved authentication mutations with mocked Supabase", () => {
  it("refuses to sign out a different account", async () => {
    await expect(authService.signOut(state.b.user.id)).rejects.toThrow(
      "account changed",
    );
    expect(state.signOut).not.toHaveBeenCalled();
  });
  it("checks the approved owner after an earlier login operation finishes", async () => {
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    state.signIn.mockImplementationOnce(async () => {
      entered();
      await gate;
      state.session = state.b;
      return { data: { session: state.b }, error: null };
    });
    const login = authService.signIn("b@example.test", "password");
    await started;
    const logout = authService.signOut(state.a.user.id);
    const rejected = expect(logout).rejects.toThrow("account changed");
    release();
    await login;
    await rejected;
    expect(state.signOut).not.toHaveBeenCalled();
    expect(state.owner).toBe(state.b.user.id);
  });
  it("pins deletion to the approved JWT and leaves a later signed-in account alone", async () => {
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    state.invoke.mockImplementationOnce(async () => {
      entered();
      await gate;
      return { error: null };
    });
    const deleting = authService.deleteAccount(state.a.user.id);
    await started;
    await authService.signIn("b@example.test", "password");
    release();
    await deleting;
    expect(state.invoke).toHaveBeenCalledWith(
      "delete-account",
      expect.objectContaining({
        headers: { Authorization: "Bearer approved-a-token" },
      }),
    );
    expect(state.signOut).not.toHaveBeenCalled();
    expect(state.owner).toBe(state.b.user.id);
  });
});
