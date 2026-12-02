import { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { Redirect } from "expo-router";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
import { authService } from "../src/services/auth";
import { readJournalProfile, saveJournalProfile } from "../src/journal/cloud";
import { useToast } from "../src/components/Toast";
import { JAction, JournalScreen } from "../src/journal/ui";
import { isLocalOnlyDevelopment } from "../src/config/development";
export default function Index() {
  const { ownerId, preferences } = useDaywriteStore((s) => s.data);
  const [route, setRoute] = useState<{
    owner: string;
    to: "/auth" | "/onboarding" | "/(tabs)";
  } | null>(null);
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const toast = useToast();
  useEffect(() => {
    if (isLocalOnlyDevelopment()) return;
    let live = true;
    void (async () => {
      const session = await authService.getSession().catch(() => null);
      if (!live) return;
      if (!session) {
        const offline = await authService.getOfflineAccount().catch(() => null);
        if (live)
          setRoute({
            owner: ownerId,
            to:
              offline?.ownerId === ownerId && preferences.onboarded
                ? "/(tabs)"
                : "/auth",
          });
        return;
      }
      if (session.user.id !== ownerId) return;
      if (preferences.onboarded) {
        setRoute({ owner: ownerId, to: "/(tabs)" });
        // Install the remote marker for accounts onboarded before cloud backup.
        await saveJournalProfile(ownerId, {
          onboarded: true,
          display_name: preferences.displayName,
          timezone: preferences.timezone,
        }).catch(() => {});
        return;
      }
      const profile = await readJournalProfile(ownerId);
      if (!live || useDaywriteStore.getState().data.ownerId !== ownerId) return;
      if (profile?.onboarded) {
        await useDaywriteStore.getState().updatePreferences({
          onboarded: true,
          displayName: profile.display_name || preferences.displayName,
          ...(profile.timezone ? { timezone: profile.timezone } : {}),
        });
      }
      if (live)
        setRoute({
          owner: ownerId,
          to: profile?.onboarded ? "/(tabs)" : "/onboarding",
        });
    })().catch(() => {
      if (live) {
        setFailure(true);
        toast(
          "Could not check your Daywrite account. Reconnect and try again.",
          "error",
        );
      }
    });
    return () => {
      live = false;
    };
  }, [
    ownerId,
    preferences.onboarded,
    preferences.displayName,
    preferences.timezone,
    retry,
    toast,
  ]);
  if (isLocalOnlyDevelopment())
    return (
      <Redirect href={preferences.onboarded ? "/(tabs)" : "/onboarding"} />
    );
  if (route?.owner === ownerId) return <Redirect href={route.to} />;
  if (failure)
    return (
      <JournalScreen title="Open your journal">
        <JAction
          label="Try again"
          onPress={() => {
            setFailure(false);
            setRetry((n) => n + 1);
          }}
        />
      </JournalScreen>
    );
  return <ActivityIndicator accessibilityLabel="Opening Daywrite" />;
}
