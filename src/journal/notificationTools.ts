import { Linking, Platform } from "react-native";
import { notificationService } from "../services/notifications";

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
  n.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
