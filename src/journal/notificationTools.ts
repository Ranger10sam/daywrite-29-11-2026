import { habitReminderCopy } from "./habitReminderCopy";
import type { Space } from "./companionModel";
import { Linking, Platform } from "react-native";
import { notificationService } from "../services/notifications";

export const notificationExamples = {
  habit: {
    title: "Practice singing",
    cue: "After tea",
    target: "10 minutes",
    kind: "habit",
    time: "19:00",
  },
  once: {
    title: "Return the library book",
    cue: "On the way home",
    kind: "once",
    time: "17:30",
  },
} as const;

// Inspect both app permission and the actual reminder channel: either can block delivery.
export async function notificationAccess() {
  if (Platform.OS === "web")
    return { supported: false, enabled: false, canAskAgain: false };
  const n = await import("expo-notifications");
  const permission = await n.getPermissionsAsync();
  const channel =
    Platform.OS === "android"
      ? await n.getNotificationChannelAsync("daywrite-gentle")
      : null;
  return {
    supported: true,
    enabled:
      permission.granted && channel?.importance !== n.AndroidImportance.NONE,
    canAskAgain: permission.canAskAgain,
    channelBlocked: channel?.importance === n.AndroidImportance.NONE,
  };
}
export async function enableJournalNotifications() {
  const access = await notificationAccess();
  if (!access.supported)
    throw new Error(
      "Device notifications are available in the Android or iOS app.",
    );
  if (access.channelBlocked || !access.canAskAgain) {
    await Linking.openSettings();
    return;
  }
  await notificationService.requestPermission();
}
export async function presentForegroundNotifications() {
  if (Platform.OS === "web") return;
  const n = await import("expo-notifications");
  // Foreground tests use the same system notification presentation as real reminders.
  n.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
export async function scheduleNotificationTest(
  kind: keyof typeof notificationExamples,
  seconds: number,
  space?: Space,
) {
  if (![5, 15].includes(seconds))
    throw new Error("Choose a supported test delay.");
  if (!(await notificationAccess()).enabled)
    throw new Error(
      "Enable app notifications and the Gentle reminders channel first.",
    );
  // Creates the channel when permission was already granted outside this app flow.
  await notificationService.requestPermission();
  await presentForegroundNotifications();
  const n = await import("expo-notifications");
  const identifier = `journal-test:${kind}`;
  await n.cancelScheduledNotificationAsync(identifier);
  const copy = habitReminderCopy(space ?? notificationExamples[kind]);
  await n.scheduleNotificationAsync({
    identifier,
    content: {
      ...copy,
      title: "Test · " + copy.title,
      sound: "default",
      data: { kind: "journal-notification-test" },
    },
    trigger: {
      type: n.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      repeats: false,
      channelId: "daywrite-gentle",
    },
  });
}
export async function cancelNotificationTests() {
  if (Platform.OS === "web") return;
  const n = await import("expo-notifications");
  for (const kind of Object.keys(notificationExamples))
    await n.cancelScheduledNotificationAsync(`journal-test:${kind}`);
}
