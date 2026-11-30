/** Share only the short-lived PKCE verifier across tabs; keep session tokens tab-scoped. */
const storageFor = (key: string) =>
  key.endsWith("-code-verifier")
    ? globalThis.localStorage
    : globalThis.sessionStorage;
export const authWebStorage = {
  getItem: (key: string) => storageFor(key)?.getItem(key) ?? null,
  setItem: (key: string, value: string) => storageFor(key)?.setItem(key, value),
  removeItem: (key: string) => storageFor(key)?.removeItem(key),
};
