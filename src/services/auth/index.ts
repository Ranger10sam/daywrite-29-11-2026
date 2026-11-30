import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { launchGoogleSignIn } from "./google";
import { authRedirectUrl as redirectTo, isAuthCallbackUrl } from "./redirect";
import { isLocalOnlyDevelopment } from "../../config/development";
import { getSupabase, requireSupabase, startSessionRefresh } from "./client";
import {
  forgetAccount,
  getOfflineAccount,
  rememberAccount,
  getAccountGeneration,
} from "./context";

export { getSupabase, startSessionRefresh };
let googleSignInPending = false;
let googleGeneration: number | undefined;
let identityOperations: Promise<unknown> = Promise.resolve();
let callbackAttempt: { code: string; promise: Promise<boolean> } | undefined;
function withIdentityOperation<T>(operation: () => Promise<T>): Promise<T> {
  const task = identityOperations.then(operation);
  identityOperations = task.catch(() => {});
  return task;
}
class AccountChangedError extends Error {}
export class ReauthenticationRequiredError extends Error {}
async function rememberAuthenticated(session: Session): Promise<void> {
  await rememberAccount(session);
}
async function clearAuthenticated(): Promise<void> {
  await forgetAccount();
}
async function rememberReturnedSession(
  session: Session,
  startedGeneration: number,
): Promise<void> {
  if (
    startedGeneration !== getAccountGeneration() &&
    (await getOfflineAccount())?.ownerId !== session.user.id
  )
    throw new Error(
      "Your account changed while this request was running. Please try again.",
    );
  await rememberAuthenticated(session);
}
export const authService = {
  isConfigured: () => Boolean(getSupabase()),
  getOfflineAccount: () =>
    isLocalOnlyDevelopment() ? Promise.resolve(null) : getOfflineAccount(),
  async getSession(): Promise<Session | null> {
    const client = getSupabase();
    if (!client) return null;
    const startedGeneration = getAccountGeneration();
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (data.session) {
      if (
        startedGeneration !== getAccountGeneration() &&
        (await getOfflineAccount())?.ownerId !== data.session.user.id
      )
        return null;
      await rememberAuthenticated(data.session);
    }
    return data.session;
  },
  subscribe(
    callback: (event: AuthChangeEvent, session: Session | null) => void,
  ): () => void {
    const client = getSupabase();
    if (!client) return () => undefined;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Do not await Supabase auth methods inside its callback (the SDK holds
      // an auth lock). Secure local context updates can finish independently.
      if (event === "SIGNED_OUT")
        void clearAuthenticated().catch(() => undefined);
      else if (
        session &&
        ["SIGNED_IN", "TOKEN_REFRESHED", "INITIAL_SESSION"].includes(event)
      )
        void rememberAuthenticated(session).catch(() => undefined);
      callback(event, session);
    });
    return () => data.subscription.unsubscribe();
  },
  async signInWithGoogle(): Promise<boolean> {
    if (googleSignInPending) throw new Error("Google sign-in is already open.");
    googleSignInPending = true;
    googleGeneration = getAccountGeneration();
    try {
      const { data, error } = await withIdentityOperation(() =>
        requireSupabase().auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo,
            skipBrowserRedirect: true,
            queryParams: { prompt: "select_account" },
          },
        }),
      );
      if (error) throw error;
      if (googleGeneration !== getAccountGeneration())
        throw new AccountChangedError(
          "Your account changed. Start Google sign-in again.",
        );
      if (!data.url)
        throw new Error(
          "Google sign-in is unavailable. Check the Supabase Google provider configuration.",
        );
      // Do not hold the identity queue while the browser is open: the root
      // deep-link handler needs that queue to exchange this same one-use code.
      const callbackUrl = await launchGoogleSignIn(data.url, redirectTo);
      if (!callbackUrl) return false; // Browser navigation or user cancellation.
      if (!isAuthCallbackUrl(callbackUrl))
        throw new Error(
          "Google did not return to the configured app callback.",
        );
      await authService.handleCallback(callbackUrl);
      return true;
    } finally {
      googleSignInPending = false;
      googleGeneration = undefined;
    }
  },
  async handleCallback(url: string): Promise<boolean> {
    if (!isAuthCallbackUrl(url)) return false;
    const parsed = new URL(url);
    if (
      parsed.searchParams.has("error") ||
      new URLSearchParams(parsed.hash.replace(/^#/, "")).has("error")
    )
      throw new Error(
        "Google sign-in was declined or could not finish. Please try again.",
      );
    const code = parsed.searchParams.get("code");
    if (!code)
      throw new Error(
        "The sign-in link is missing its code. Start Google sign-in again on this device.",
      );
    if (callbackAttempt?.code === code) return callbackAttempt.promise;
    const expectedGeneration = googleGeneration ?? getAccountGeneration();
    const task = withIdentityOperation(async () => {
      if (expectedGeneration !== getAccountGeneration())
        throw new AccountChangedError(
          "Your account changed. Start Google sign-in again.",
        );
      const { data, error } =
        await requireSupabase().auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (!data.session)
        throw new Error(
          "Google sign-in did not create a session. Please try again.",
        );
      await rememberReturnedSession(data.session, expectedGeneration);
      return true;
    });
    callbackAttempt = { code, promise: task };
    try {
      return await task;
    } catch (error) {
      if (callbackAttempt?.code === code) callbackAttempt = undefined;
      throw error;
    }
  },
  async signOut(expectedOwnerId?: string): Promise<void> {
    const generation = getAccountGeneration();
    await withIdentityOperation(async () => {
      const ownerId = (await getOfflineAccount())?.ownerId;
      if (
        generation !== getAccountGeneration() ||
        (expectedOwnerId && ownerId !== expectedOwnerId)
      )
        throw new AccountChangedError(
          "Your account changed. Sign out from the current account.",
        );
      const client = requireSupabase();
      const { data } = await client.auth.getSession();
      if (expectedOwnerId && data.session?.user.id !== expectedOwnerId)
        throw new AccountChangedError(
          "Your account changed. Sign out from the current account.",
        );
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      if ((await getOfflineAccount())?.ownerId === ownerId)
        await clearAuthenticated();
    });
  },
  async deleteAccount(expectedOwnerId: string): Promise<void> {
    const client = requireSupabase();
    const { data } = await client.auth.getSession();
    const session = data.session;
    if (
      !session ||
      session.user.id !== expectedOwnerId ||
      (await getOfflineAccount())?.ownerId !== expectedOwnerId
    )
      throw new Error(
        "Sign in again to the account you approved before deleting it.",
      );
    const approvedOwner = session.user.id;
    const { error } = await client.functions.invoke("delete-account", {
      body: { confirmation: "DELETE" },
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (
      error &&
      "context" in error &&
      (error.context as { status?: number } | undefined)?.status === 403
    )
      throw new ReauthenticationRequiredError(
        "For account security, sign in again with Google, then return here to delete your account within ten minutes.",
      );
    if (error)
      throw new Error(
        "Account deletion could not be completed. Your account is unchanged; please retry or contact hello@formabit.in.",
      );
    if ((await getOfflineAccount())?.ownerId === approvedOwner) {
      try {
        await authService.signOut(approvedOwner);
      } catch (error) {
        if (!(error instanceof AccountChangedError)) throw error;
      }
    }
  },
};
