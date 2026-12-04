import { FeedbackToast } from "./FeedbackToast";
import { useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import {
  JournalModal,
  JAction,
  JListText,
  journalStyles as s,
  useJournalColors,
} from "./ui";
import {
  enableJournalNotifications,
  notificationAccess,
  presentForegroundNotifications,
} from "./notificationTools";

// Independent of navigation: check once on launch and once per background-to-active visit.
export function NotificationAccess() {
  const ready = useDaywriteStore((s) => s.ready);
  const c = useJournalColors();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const openingSettings = useRef(false);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    let revision = 0;
    let previous = AppState.currentState;
    const check = async () => {
      const own = ++revision;
      try {
        const access = await notificationAccess();
        if (live && own === revision)
          setVisible(access.supported && !access.enabled);
      } catch {
        if (live)
          setError(
            "Notification access could not be checked. Try again in Settings → Cloud & subscriptions.",
          );
      }
    };
    void presentForegroundNotifications().catch(() => {});
    void check();
    const listener = AppState.addEventListener("change", (state) => {
      const resumed = previous === "background" && state === "active";
      previous = state;
      if (state === "active" && openingSettings.current) {
        openingSettings.current = false;
        // Returning from permission/settings should update silently, never immediately nag again.
        revision++;
        setVisible(false);
      } else if (resumed) void check();
    });
    return () => {
      live = false;
      revision++;
      listener.remove();
    };
  }, [ready]);
  return (
    <JournalModal
      compact
      title="Gentle reminders"
      visible={visible}
      onClose={() => setVisible(false)}
    >
      <View
        accessibilityViewIsModal
        style={{
          width: "100%",
          maxWidth: 420,
          borderRadius: 26,
          padding: 24,
          gap: 16,
          backgroundColor: c.bg,
        }}
      >
        <JListText style={s.heading}>Keep a little space for you.</JListText>
        <JListText>
          Notifications are off. Turn them on so your habits and one-time
          reminders can reach you when the app is closed.
        </JListText>
        <JListText style={{ color: c.muted }}>
          You choose which activities send reminders. You can keep journaling
          without notifications.
        </JListText>
        <FeedbackToast message={error} />
        <View style={s.pair}>
          <View style={s.half}>
            <JAction
              label="Turn on"
              disabled={busy}
              onPress={() => {
                setBusy(true);
                setError("");
                openingSettings.current = true;
                void enableJournalNotifications()
                  .then(() => setVisible(false))
                  .catch(() => {
                    openingSettings.current = false;
                    setError(
                      "Could not open notification settings. Try again.",
                    );
                  })
                  .finally(() => {
                    setBusy(false);
                    if (AppState.currentState === "active")
                      openingSettings.current = false;
                  });
              }}
            />
          </View>
          <View style={s.half}>
            <JAction
              label="Not now"
              secondary
              disabled={busy}
              onPress={() => setVisible(false)}
            />
          </View>
        </View>
      </View>
    </JournalModal>
  );
}
