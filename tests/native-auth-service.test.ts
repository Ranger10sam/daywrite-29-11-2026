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
    oauth: vi.fn(),
    launch: vi.fn(),
    signOut: vi.fn(),
    invoke: vi.fn(),
    exchange: vi.fn(),
  };
});
vi.mock("../src/services/auth/google", () => ({
  launchGoogleSignIn: state.launch,
}));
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
      signInWithOAuth: state.oauth,
      signOut: state.signOut,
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
  state.oauth.mockResolvedValue({
    data: {
      url: "https://project.supabase.co/auth/v1/authorize?provider=google",
    },
    error: null,
  });
  state.launch.mockResolvedValue(
    "daywrite://auth/callback?code=google-success",
  );
  state.invoke.mockResolvedValue({ error: null });
  state.exchange.mockImplementation(async () => {
    state.session = state.b;
    return { data: { session: state.b }, error: null };
  });
});
describe("account-approved authentication mutations with mocked Supabase", () => {
  it("exchanges a one-use OAuth code once when the root and callback route both receive it", async () => {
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
  it("ignores OAuth codes from an unconfigured callback origin", async () => {
    await authService.handleCallback(
      "https://attacker.example/auth/callback?code=foreign",
    );
    expect(state.exchange).not.toHaveBeenCalled();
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
    state.exchange.mockImplementationOnce(async () => {
      entered();
      await gate;
      state.session = state.b;
      return { data: { session: state.b }, error: null };
    });
    const login = authService.handleCallback(
      "daywrite://auth/callback?code=account-switch-test",
    );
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
    await authService.handleCallback(
      "daywrite://auth/callback?code=during-delete-test",
    );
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

describe("Google-only OAuth", () => {
  it("requests Google PKCE with account selection and exchanges the browser result", async () => {
    expect(await authService.signInWithGoogle()).toBe(true);
    expect(state.oauth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "daywrite://auth/callback",
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    expect(state.launch).toHaveBeenCalledWith(
      expect.stringContaining("/authorize"),
      "daywrite://auth/callback",
    );
    expect(state.exchange).toHaveBeenCalledWith("google-success");
    expect(state.owner).toBe(state.b.user.id);
  });
  it("leaves the current account unchanged on browser cancellation", async () => {
    state.launch.mockResolvedValueOnce(null);
    expect(await authService.signInWithGoogle()).toBe(false);
    expect(state.exchange).not.toHaveBeenCalled();
    expect(state.owner).toBe(state.a.user.id);
  });
  it("reports provider configuration errors without opening the browser", async () => {
    state.oauth.mockResolvedValueOnce({
      data: { url: null },
      error: new Error("Google provider disabled"),
    });
    await expect(authService.signInWithGoogle()).rejects.toThrow(
      "provider disabled",
    );
    expect(state.launch).not.toHaveBeenCalled();
  });
  it("rejects a mismatched browser callback without exchanging its code", async () => {
    state.launch.mockResolvedValueOnce(
      "https://attacker.example/auth/callback?code=wrong",
    );
    await expect(authService.signInWithGoogle()).rejects.toThrow(
      "configured app callback",
    );
    expect(state.exchange).not.toHaveBeenCalled();
  });
  it.each([
    "daywrite://auth/callback?error=access_denied&error_description=private-details",
    "daywrite://auth/callback#error=access_denied&error_description=private-details",
  ])(
    "handles provider denial without exposing raw provider details: %s",
    async (url) => {
      await expect(authService.handleCallback(url)).rejects.toThrow("declined");
      expect(state.exchange).not.toHaveBeenCalled();
    },
  );
  it("rejects a changed account and a second login while the browser is open", async () => {
    let release!: (url: string) => void;
    state.launch.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    const signingIn = authService.signInWithGoogle();
    await vi.waitFor(() => expect(state.launch).toHaveBeenCalled());
    await expect(authService.signInWithGoogle()).rejects.toThrow(
      "already open",
    );
    state.generation++;
    release("daywrite://auth/callback?code=stale-browser-result");
    await expect(signingIn).rejects.toThrow("account changed");
    expect(state.exchange).not.toHaveBeenCalled();
  });
});

it("requires fresh Google authentication when deletion returns 403", async () => {
  state.invoke.mockResolvedValueOnce({ error: { context: { status: 403 } } });
  await expect(
    authService.deleteAccount(state.a.user.id),
  ).rejects.toBeInstanceOf(ReauthenticationRequiredError);
  expect(state.signOut).not.toHaveBeenCalled();
});
