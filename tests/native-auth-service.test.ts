import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authService,
  ReauthenticationRequiredError,
} from "../src/services/auth";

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
    oauth: vi.fn(),
    exchange: vi.fn(async () => ({ error: null })),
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
      signInWithOAuth: state.oauth,
      signOut: state.signOut,
      updateUser: state.update,
      exchangeCodeForSession: state.exchange,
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
  it("exchanges a one-use email code once when the root and callback route both receive it", async () => {
    await Promise.all([
      authService.handleCallback(
        "daywrite://auth/callback?code=one-use-code-test",
      ),
      authService.handleCallback(
        "daywrite://auth/callback?code=one-use-code-test",
      ),
    ]);
    expect(state.exchange).toHaveBeenCalledTimes(1);
    expect(state.exchange).toHaveBeenCalledWith("one-use-code-test");
  });
  it("ignores verification codes from an unconfigured callback origin", async () => {
    await authService.handleCallback(
      "https://attacker.example/auth/callback?code=foreign",
    );
    expect(state.exchange).not.toHaveBeenCalled();
  });
  it("starts Google sign-in through the app redirect without leaving the app itself", async () => {
    state.oauth.mockResolvedValueOnce({
      data: { url: "https://project.supabase.co/auth/v1/authorize?provider=google" },
      error: null,
    });
    await expect(authService.startGoogleSignIn()).resolves.toBe(
      "https://project.supabase.co/auth/v1/authorize?provider=google",
    );
    expect(state.oauth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "daywrite://auth/callback",
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
  });
  it.each([
    "daywrite://auth/callback?error=access_denied&error_description=User+cancelled+the+login",
    "daywrite://auth/callback#error=access_denied&error_description=User+cancelled+the+login",
  ])("reports a provider error redirect instead of a missing code: %s", async (url) => {
    await expect(authService.handleCallback(url)).rejects.toThrow(
      "Sign-in did not finish: User cancelled the login",
    );
    expect(state.exchange).not.toHaveBeenCalled();
  });
  it("asks for a fresh sign-in when the server rejects a stale session for deletion", async () => {
    state.invoke.mockResolvedValueOnce({
      error: { message: "Forbidden", context: { status: 403 } },
    });
    await expect(
      authService.deleteAccount(state.a.user.id),
    ).rejects.toBeInstanceOf(ReauthenticationRequiredError);
    expect(state.signOut).not.toHaveBeenCalled();
  });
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
