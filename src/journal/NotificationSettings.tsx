import { habitDefinitions } from "./habits";
import { useJournal } from "./store";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { useToast } from "../components/Toast";
import { useCallback, useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { JAction, JListText, journalStyles as s } from "./ui";
import {
  cancelNotificationTests,
  enableJournalNotifications,
  notificationAccess,
  scheduleNotificationTest,
} from "./notificationTools";

// Manual diagnostics never create journal entries, habits, or repeating test notifications.
export function NotificationSettings() {
  const toast = useToast();
  const exampleFor = (kind: "habit" | "once") => {
    const { entries, habitRecords } = useJournal.getState();
    const owner = useDaywriteStore.getState().data.ownerId;
    return habitDefinitions(entries, habitRecords, owner).find(
      (h) =>
        !h.archivedOn &&
        h.space.active &&
        h.space.kind === kind &&
        h.space.notify,
    )?.space;
  };
  const [status, setStatus] = useState("Checking notification access…");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const access = await notificationAccess();
    setStatus(
      !access.supported
        ? "Device notifications require the native app."
        : access.enabled
          ? "Notifications are on."
          : "Notifications are off. Check app permission and the Gentle reminders channel.",
    );
  }, []);
  useEffect(() => {
    let live = true;
    void notificationAccess()
      .then((access) => {
        if (live)
          setStatus(
            !access.supported
              ? "Device notifications require the native app."
              : access.enabled
                ? "Notifications are on."
                : "Notifications are off. Check app permission and the Gentle reminders channel.",
          );
      })
      .catch(() => {
        if (live) {
          toast("Could not read notification settings.", "error");
          setStatus("Open device settings to check access.");
        }
      });
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh().catch(() => {});
    });
    return () => {
      live = false;
      listener.remove();
    };
  }, [refresh, toast]);
  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage(success);
      await refresh();
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Notification test failed.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 18 }}>
      <JListText>{status}</JListText>
      <JAction
        label="Enable notifications / settings"
        disabled={busy}
        onPress={() => {
          void run(
            enableJournalNotifications,
            "Notification settings opened. Return here to check access.",
          );
        }}
      />
      {process.env.EXPO_PUBLIC_SHOW_TEST_TOOLS === "true" && (
        <>
          <JListText style={s.heading}>Try a gentle reminder.</JListText>
          <JListText>
            Tests use one of your saved reminders when available, or a sample.
            Keep the app open for the 5-second test, or press Home after the
            15-second test to check background delivery.
          </JListText>
          {(["habit", "once"] as const).map((kind) => (
            <View key={kind} style={{ gap: 10 }}>
              <JListText>
                {kind === "habit"
                  ? "Daily habit reminder"
                  : "One-time reminder"}
              </JListText>
              <View style={s.pair}>
                {([5, 15] as const).map((delay) => (
                  <View key={delay} style={s.half}>
                    <JAction
                      label={`Test ${kind === "habit" ? "habit" : "one-time"} · ${delay}s`}
                      secondary={delay === 15}
                      disabled={busy}
                      onPress={() => {
                        void run(
                          () =>
                            scheduleNotificationTest(
                              kind,
                              delay,
                              exampleFor(kind),
                            ),
                          `Test scheduled in ${delay} seconds. Check your notification shade; sound and banners follow device settings.`,
                        );
                      }}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))}
          <JAction
            label="Cancel pending tests"
            secondary
            disabled={busy}
            onPress={() => {
              void run(
                cancelNotificationTests,
                "Pending test notifications cancelled. Your real reminders are unchanged.",
              );
            }}
          />
          <JListText>
            Focus / Do Not Disturb, battery restrictions, channel sound settings
            and device scheduling can affect delivery. These tests use local
            device notifications; they do not test remote push.
          </JListText>
        </>
      )}
      {!!message && (
        <JListText accessibilityLiveRegion="polite">{message}</JListText>
      )}
    </View>
  );
}
