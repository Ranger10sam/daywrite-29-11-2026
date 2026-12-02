import { useState } from "react";
import { router } from "expo-router";
import { authService } from "../../src/services/auth";
import {
  JournalScreen,
  JListText,
  JAction,
  useJournalColors,
  journalStyles as s,
} from "../../src/journal/ui";
export default function Auth() {
  const c = useJournalColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <JournalScreen back title="A space for your words.">
      <JListText style={s.heading}>Come as you are.</JListText>
      <JListText>
        Sign in with Google to use free AI reflections. Your journal is saved in
        your account’s space on this device.
      </JListText>
      <JListText style={{ color: c.muted }}>
        Continue with Google to create your account or return to it. Each
        account has its own private journal on this device.
      </JListText>
      <JListText>
        Your pages stay in their original account space when you sign in or
        switch accounts. This MVP does not upload or sync journal pages.
      </JListText>
      <JAction
        label={busy ? "Opening Google�" : "Continue with Google"}
        disabled={busy || !authService.isConfigured()}
        onPress={() => {
          setBusy(true);
          setError("");
          void authService
            .signInWithGoogle()
            .then((ok) => {
              if (ok) router.replace("/");
            })
            .catch((e) =>
              setError(
                e instanceof Error ? e.message : "Sign-in could not finish.",
              ),
            )
            .finally(() => setBusy(false));
        }}
      />
      {!authService.isConfigured() && (
        <JListText style={{ color: c.muted }}>
          Account services are not configured in this mode. Your device-only
          journal is available.
        </JListText>
      )}
      {!!error && <JListText>{error}</JListText>}
    </JournalScreen>
  );
}
