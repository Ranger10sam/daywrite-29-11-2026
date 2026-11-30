import { afterEach, it, expect, vi } from "vitest";
import { authWebStorage } from "../src/services/auth/webSession";
const memory = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
};
afterEach(() => vi.unstubAllGlobals());
it("lets a new email-link tab use the PKCE verifier without sharing session credentials", () => {
  const shared = memory(),
    tabA = memory(),
    tabB = memory();
  vi.stubGlobal("localStorage", shared);
  vi.stubGlobal("sessionStorage", tabA);
  authWebStorage.setItem(
    "sb-project-auth-token-code-verifier",
    "private-verifier",
  );
  authWebStorage.setItem("sb-project-auth-token", "private-session");
  vi.stubGlobal("sessionStorage", tabB);
  expect(authWebStorage.getItem("sb-project-auth-token-code-verifier")).toBe(
    "private-verifier",
  );
  expect(authWebStorage.getItem("sb-project-auth-token")).toBeNull();
  expect(shared.getItem("sb-project-auth-token")).toBeNull();
  authWebStorage.removeItem("sb-project-auth-token-code-verifier");
  expect(shared.getItem("sb-project-auth-token-code-verifier")).toBeNull();
});
