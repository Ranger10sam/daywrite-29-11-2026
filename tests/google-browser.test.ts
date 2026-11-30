import { beforeEach, describe, expect, it, vi } from "vitest";
import { isOAuthReturnPending } from "../src/services/auth/redirect";
import { launchGoogleSignIn } from "../src/services/auth/google";
const mock = vi.hoisted(() => ({ platform: { OS: "android" }, open: vi.fn() }));
vi.mock("react-native", () => ({ Platform: mock.platform }));
vi.mock("expo-web-browser", () => ({ openAuthSessionAsync: mock.open }));
beforeEach(() => {
  vi.clearAllMocks();
  mock.platform.OS = "android";
  vi.unstubAllGlobals();
});
describe("system browser OAuth adapter", () => {
  it("returns the native success callback and preserves the configured redirect", async () => {
    mock.open.mockResolvedValue({
      type: "success",
      url: "daywrite://auth/callback?code=opaque",
    });
    expect(
      await launchGoogleSignIn(
        "https://project.supabase.co/auth/v1/authorize",
        "daywrite://auth/callback",
      ),
    ).toContain("code=opaque");
    expect(mock.open).toHaveBeenCalledWith(
      "https://project.supabase.co/auth/v1/authorize",
      "daywrite://auth/callback",
    );
  });
  it("treats dismissals as cancellation", async () => {
    mock.open.mockResolvedValue({ type: "cancel" });
    expect(
      await launchGoogleSignIn(
        "https://project.supabase.co/auth/v1/authorize",
        "daywrite://auth/callback",
      ),
    ).toBeNull();
  });
  it("uses same-tab navigation on web without invoking a native browser", async () => {
    mock.platform.OS = "web";
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    expect(
      await launchGoogleSignIn(
        "https://project.supabase.co/auth/v1/authorize",
        "http://localhost:8081/auth/callback",
      ),
    ).toBeNull();
    expect(assign).toHaveBeenCalledWith(
      "https://project.supabase.co/auth/v1/authorize",
    );
    expect(mock.open).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  it("refuses insecure remote authentication URLs", async () => {
    await expect(
      launchGoogleSignIn(
        "http://attacker.example/",
        "daywrite://auth/callback",
      ),
    ).rejects.toThrow("secure authentication URL");
    expect(mock.open).not.toHaveBeenCalled();
  });
});

it("suppresses duplicate native routing only while the browser awaits return", async () => {
  let release!: (value: { type: string }) => void;
  mock.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const login = launchGoogleSignIn(
    "https://project.supabase.co/auth/v1/authorize",
    "daywrite://auth/callback",
  );
  await vi.waitFor(() => expect(isOAuthReturnPending()).toBe(true));
  release({ type: "cancel" });
  await login;
  expect(isOAuthReturnPending()).toBe(false);
});
