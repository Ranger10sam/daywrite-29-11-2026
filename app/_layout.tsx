import { DeliveryOpen } from "../src/journal/DeliveryOpen";
import { PricingModal } from "../src/journal/Pricing";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import * as Linking from "expo-linking";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
import { authService, startSessionRefresh } from "../src/services/auth";
import { Button, ErrorText, Label } from "../src/components/ui";
import { useTheme } from "../src/theme/useTheme";
import { useJournalRuntime } from "../src/journal/runtime";
import { ToastProvider } from "../src/components/Toast";
import { useJournalColors, useJournalMotion } from "../src/journal/ui";
import { NotificationAccess } from "../src/journal/NotificationAccess";
import { prefetchMoodImages } from "../src/journal/moodAssets";

function JournalRuntime() {
  useJournalRuntime();
  return <NotificationAccess />;
}

export default function RootLayout() {
  const [fonts, fontError] = useFonts({
    Nunito_500Medium: require("@expo-google-fonts/nunito/500Medium/Nunito_500Medium.ttf"),
    Nunito_700Bold: require("@expo-google-fonts/nunito/700Bold/Nunito_700Bold.ttf"),
    Nunito_800ExtraBold: require("@expo-google-fonts/nunito/800ExtraBold/Nunito_800ExtraBold.ttf"),
  });
  const ready = useDaywriteStore((s) => s.ready);
  const error = useDaywriteStore((s) => s.error);
  const ownerId = useDaywriteStore((s) => s.data.ownerId);
  const t = useTheme();
  const journalColors = useJournalColors();
  const motion = useJournalMotion();
  const reducedMotion = useDaywriteStore(
    (s) => s.data.preferences.reducedMotion,
  );
  const [startupError, setStartupError] = useState("");
  const identity = useRef<string | null | undefined>(undefined);
  const identityRevision = useRef(0);
  useEffect(() => {
    if (!ready || (!fonts && !fontError)) return;
    const timer = setTimeout(() => {
      void prefetchMoodImages(motion).catch((error: unknown) => {
        console.warn("Could not preload mood images:", error);
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, fonts, fontError, motion]);
  useEffect(() => {
    let active = true;
    const store = useDaywriteStore.getState();
    const restore = async () => {
      const revision = identityRevision.current;
      let ownerId: string | undefined;
      try {
        const session = await authService.getSession();
        ownerId =
          session?.user.id ?? (await authService.getOfflineAccount())?.ownerId;
      } catch {
        ownerId = (await authService.getOfflineAccount())?.ownerId;
      }
      if (!active || revision !== identityRevision.current) return;
      identity.current = ownerId ?? null;
      await store.initialize(ownerId);
    };
    void restore().catch((e) => {
      if (active)
        setStartupError(
          e instanceof Error ? e.message : "Could not load your local data.",
        );
    });
    const stop = authService.subscribe((event, session) => {
      const next = session?.user.id ?? null;
      if (event === "INITIAL_SESSION" || next === identity.current) return;
      identityRevision.current++;
      identity.current = next;
      void useDaywriteStore
        .getState()
        .switchOwner(session?.user.id)
        .catch((e) => setStartupError(String(e)));
    });
    const stopRefresh = startSessionRefresh();
    const onUrl = (url: string) => {
      void authService
        .handleCallback(url)
        .catch((e) => setStartupError(String(e)));
    };
    void Linking.getInitialURL().then((url) => {
      if (url) onUrl(url);
    });
    const links = Linking.addEventListener("url", (event) => onUrl(event.url));
    return () => {
      active = false;
      stop();
      stopRefresh();
      links.remove();
    };
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ToastProvider key={ownerId}>
          <JournalRuntime />
          {ready && (fonts || fontError) && <DeliveryOpen key={ownerId} owner={ownerId} />}
          {ready && <PricingModal key={`pricing:${ownerId}`} />}
          <StatusBar style={journalColors.dark ? "light" : "dark"} />
          {!ready || (!fonts && !fontError) ? (
            <View
              style={{
                flex: 1,
                backgroundColor: t.background,
                justifyContent: "center",
                padding: 32,
                gap: 18,
              }}
            >
              <ActivityIndicator color={t.strong} />
              <Label style={{ textAlign: "center" }}>
                Opening your next chapter…
              </Label>
              <ErrorText message={startupError || error} />
              {(startupError || error) && (
                <Button
                  label="Try again"
                  onPress={async () => {
                    const context = await authService.getOfflineAccount();
                    await useDaywriteStore
                      .getState()
                      .initialize(context?.ownerId);
                  }}
                />
              )}
            </View>
          ) : (
            <Stack
              key={ownerId}
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: t.background },
                animation: reducedMotion ? "none" : "fade_from_bottom",
              }}
            />
          )}
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
