import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { isLocalOnlyDevelopment } from "../../config/development";
import { getSupabase, requireSupabase, startSessionRefresh } from "./client";
import {
  forgetAccount,
  getOfflineAccount,
  rememberAccount,
  getAccountGeneration,
} from "./context";
import { authRedirectUrl as redirectTo, isAuthCallbackUrl } from "./redirect";

export { getSupabase, startSessionRefresh };
const googleAuthEnabled =
  process.env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
let identityOperations: Promise<unknown> = Promise.resolve();
let callbackAttempt: { code: string; promise: Promise<void> } | undefined;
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
  isGoogleEnabled: () => googleAuthEnabled && Boolean(getSupabase()),
  redirectUrl: redirectTo,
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
  async signUp(email: string, password: string) {
    return withIdentityOperation(async () => {
      const startedGeneration = getAccountGeneration();
      const { data, error } = await requireSupabase().auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) throw error;
      if (data.session)
        await rememberReturnedSession(data.session, startedGeneration);
      return { session: data.session, verificationRequired: !data.session };
    });
  },
  async signIn(email: string, password: string) {
    return withIdentityOperation(async () => {
      const startedGeneration = getAccountGeneration();
      const { data, error } = await requireSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      await rememberReturnedSession(data.session, startedGeneration);
      return data.session;
    });
  },
  /** Returns the Google consent URL; the caller opens it and passes the redirect to handleCallback. */
  async startGoogleSignIn(): Promise<string> {
    const { data, error } = await requireSupabase().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) throw error;
    if (!data.url)
      throw new Error("Google sign-in could not start. Please try again.");
    return data.url;
  },
  async resetPassword(email: string): Promise<void> {
    const { error } = await requireSupabase().auth.resetPasswordForEmail(
      email.trim(),
      { redirectTo },
    );
    if (error) throw error;
  },
  async updatePassword(password: string): Promise<void> {
    const generation = getAccountGeneration();
    return withIdentityOperation(async () => {
      const owner = (await getOfflineAccount())?.ownerId;
      if (!owner || generation !== getAccountGeneration())
        throw new AccountChangedError(
          "Your account changed. Sign in again before changing its password.",
        );
      const client = requireSupabase();
      const { data } = await client.auth.getSession();
      if (data.session?.user.id !== owner)
        throw new AccountChangedError(
          "Sign in to the account whose password you want to change.",
        );
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
    });
  },
  async handleCallback(url: string): Promise<void> {
    if (!isAuthCallbackUrl(url)) return;
    const parsed = new URL(url);
    // Supabase returns provider/link failures as query or fragment parameters.
    const failure = [
      parsed.searchParams,
      new URLSearchParams(parsed.hash.replace(/^#/, "")),
    ]
      .map((params) => params.get("error_description") || params.get("error"))
      .find(Boolean);
    if (failure) throw new Error(`Sign-in did not finish: ${failure}`);
    const code = parsed.searchParams.get("code");
    if (!code)
      throw new Error(
        "The verification link is missing its code. Open the newest link on the device where you requested it.",
      );
    if (callbackAttempt?.code === code) return callbackAttempt.promise;
    const task = withIdentityOperation(async () => {
      const { error } =
        await requireSupabase().auth.exchangeCodeForSession(code);
      if (error) throw error;
    });
    callbackAttempt = { code, promise: task };
    try {
      await task;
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
        "For account security, sign in again (with your password or Google), then return here to delete your account within ten minutes.",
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
