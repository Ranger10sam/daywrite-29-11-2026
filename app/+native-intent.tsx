import {
  isAuthCallbackUrl,
  isOAuthReturnPending,
} from "../src/services/auth/redirect";

// An in-app Google sign-in finishes on the screen that started it, so its
// redirect must not push the callback route. Email links still open it.
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  if (!initial && isOAuthReturnPending() && isAuthCallbackUrl(path))
    return null;
  return path;
}
