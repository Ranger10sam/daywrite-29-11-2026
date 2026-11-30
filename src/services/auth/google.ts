import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { authService } from "./index";
import { setOAuthReturnPending } from "./redirect";

/** Resolves true once the Google session is stored, false if the browser was closed. */
export async function signInWithGoogle(): Promise<boolean> {
  const url = await authService.startGoogleSignIn();
  if (Platform.OS === "web") {
    // A full-page redirect keeps the PKCE verifier in this tab; /auth/callback
    // finishes it. Stay pending so callers do not report a cancellation.
    window.location.assign(url);
    return new Promise<boolean>(() => undefined);
  }
  setOAuthReturnPending(true);
  try {
    const result = await WebBrowser.openAuthSessionAsync(
      url,
      authService.redirectUrl,
    );
    if (result.type !== "success") return false;
    await authService.handleCallback(result.url);
    return true;
  } finally {
    setOAuthReturnPending(false);
  }
}
