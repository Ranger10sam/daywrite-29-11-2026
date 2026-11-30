import { Platform } from "react-native";
import { setOAuthReturnPending } from "./redirect";

/** Supabase hosts OAuth; Google credentials never enter the app bundle. */
export async function launchGoogleSignIn(
  url: string,
  redirectTo: string,
): Promise<string | null> {
  const target = new URL(url);
  if (
    target.protocol !== "https:" &&
    !(
      target.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(target.hostname)
    )
  )
    throw new Error("Google sign-in requires a secure authentication URL.");
  if (Platform.OS === "web") {
    // Same-tab navigation keeps PKCE state and avoids popup blockers.
    window.location.assign(url);
    return null;
  }
  const { openAuthSessionAsync } = await import("expo-web-browser");
  setOAuthReturnPending(true);
  try {
    const result = await openAuthSessionAsync(url, redirectTo);
    return result.type === "success" ? result.url : null;
  } finally {
    setOAuthReturnPending(false);
  }
}
