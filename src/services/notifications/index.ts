import { Platform } from "react-native";
import type { Companion } from "../../core/companion-schema";
import type { Journey, Mission, Preferences } from "../../core/types";
import { reminderCandidates } from "./rules";

let reminderRevision = 0;
let reminderQueue: Promise<unknown> = Promise.resolve();

export const notificationService = {
  async permission(): Promise<
    "granted" | "denied" | "undetermined" | "unavailable"
  > {
    if (Platform.OS === "web") return "unavailable";
    const Notifications = await import("expo-notifications");
    const permission = await Notifications.getPermissionsAsync();
    return permission.status;
  },
  async requestPermission(): Promise<boolean> {
    if (Platform.OS === "web") return false;
    const Notifications = await import("expo-notifications");
    if (Platform.OS === "android")
      await Notifications.setNotificationChannelAsync("daywrite-gentle", {
        name: "Gentle reminders",
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 100],
        sound: "default",
      });
    return (await Notifications.requestPermissionsAsync()).granted;
  },
  async synchronize(
    journeys: Journey[],
    missions: Mission[],
    preferences: Preferences,
    companion?: Companion,
  ): Promise<number> {
    if (Platform.OS === "web") return 0;
    const revision = ++reminderRevision;
    const task = reminderQueue.then(async () => {
      if (revision !== reminderRevision) return 0;
      const Notifications = await import("expo-notifications");
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });
      const existing = await Notifications.getAllScheduledNotificationsAsync();
      const desired = reminderCandidates(
        journeys,
        missions,
        preferences,
        new Date(),
        companion,
      );
      const ids = new Set(desired.map((item) => item.id));
      for (const scheduled of existing)
        if (
          scheduled.identifier.startsWith("daywrite:") &&
          !ids.has(scheduled.identifier)
        )
          await Notifications.cancelScheduledNotificationAsync(
            scheduled.identifier,
          );
      if (!(await Notifications.getPermissionsAsync()).granted) return 0;
      for (const item of desired) {
        if (revision !== reminderRevision) return 0;
        // Reusing an identifier replaces edits instead of accumulating duplicates.
        await Notifications.scheduleNotificationAsync({
          identifier: item.id,
          content: {
            title: item.title,
            body: item.body,
            data: { url: item.url },
            sound: false,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: item.at,
            channelId: "daywrite-gentle",
          },
        });
      }
      return desired.length;
    });
    reminderQueue = task.catch(() => undefined);
    return task;
  },
  async clear(): Promise<void> {
    if (Platform.OS === "web") return;
    ++reminderRevision;
    const task = reminderQueue.then(async () => {
      const Notifications = await import("expo-notifications");
      for (const item of await Notifications.getAllScheduledNotificationsAsync())
        if (item.identifier.startsWith("daywrite:"))
          await Notifications.cancelScheduledNotificationAsync(item.identifier);
    });
    reminderQueue = task.catch(() => undefined);
    await task;
  },
  async subscribeToOpen(callback: (url: string) => void): Promise<() => void> {
    if (Platform.OS === "web") return () => undefined;
    const Notifications = await import("expo-notifications");
    const handle = (response: {
      notification: {
        request: { content: { data?: Record<string, unknown> } };
      };
    }) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === "string" && url.startsWith("daywrite://"))
        callback(url);
    };
    const previous = await Notifications.getLastNotificationResponseAsync();
    if (previous) handle(previous);
    const subscription =
      Notifications.addNotificationResponseReceivedListener(handle);
    return () => subscription.remove();
  },
};
