import { useToast } from "../components/Toast";
import { useCallback, useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { JAction, JListText } from "./ui";
import {
  enableJournalNotifications,
  notificationAccess,
} from "./notificationTools";

export function NotificationSettings() {
  const toast = useToast();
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
        error instanceof Error
          ? error.message
          : "Could not open notification settings.",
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
      {!!message && (
        <JListText accessibilityLiveRegion="polite">{message}</JListText>
      )}
    </View>
  );
}
