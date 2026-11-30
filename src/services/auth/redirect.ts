export const authRedirectUrl =
  process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL || "daywrite://auth/callback";

export function isAuthCallbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const expected = new URL(authRedirectUrl);
    return (
      parsed.protocol === expected.protocol &&
      parsed.host === expected.host &&
      parsed.pathname === expected.pathname
    );
  } catch {
    return false;
  }
}

// True while an in-app browser waits for the OAuth redirect. The screen that
// opened it finishes the code exchange, so routing should not push the callback
// screen on top of it.
let oauthReturnPending = false;
export const isOAuthReturnPending = () => oauthReturnPending;
export function setOAuthReturnPending(pending: boolean): void {
  oauthReturnPending = pending;
}
