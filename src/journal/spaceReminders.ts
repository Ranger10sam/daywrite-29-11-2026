import { Platform } from "react-native";
import type { Entry } from "./model";
import { spacesFor } from "./companion";
let revision = 0;
let queue: Promise<unknown> = Promise.resolve();

// Only this feature's notifications are replaced; serialize account switches and rapid saves.
export function syncSpaceReminders(
  entries: Entry[],
  owner: string,
  today: string,
) {
  const ownRevision = ++revision;
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (Platform.OS === "web") return;
      const n = await import("expo-notifications");
      const existing = await n.getAllScheduledNotificationsAsync();
      for (const item of existing)
        if (item.identifier.startsWith("space:"))
          await n.cancelScheduledNotificationAsync(item.identifier);
      if (ownRevision !== revision || !(await n.getPermissionsAsync()).granted)
        return;
      const completed = spacesFor(entries, owner, today);
      const candidates = entries
        .filter((e) => e.ownerId === owner && e.space?.active && e.space.notify)
        .slice(0, 30);
      for (const entry of candidates) {
        if (ownRevision !== revision) return;
        const space = entry.space!;
        const [hour, minute] = space.time.split(":").map(Number);
        const due = new Date(`${space.date}T${space.time}:00`);
        if (
          space.kind === "once" &&
          (completed.find((s) => s.id === entry.id)?.done ||
            due.getTime() <= Date.now())
        )
          continue;
        await n.scheduleNotificationAsync({
          identifier: `space:${owner}:${entry.id}`,
          content: {
            title: "A little space for you",
            body: "A moment for something that matters to you.",
            data: { kind: "journal-space", owner, entryId: entry.id },
          },
          trigger:
            space.kind === "once"
              ? {
                  type: n.SchedulableTriggerInputTypes.DATE,
                  date: due,
                  channelId: "daywrite-gentle",
                }
              : {
                  type: n.SchedulableTriggerInputTypes.DAILY,
                  hour: hour!,
                  minute: minute!,
                  channelId: "daywrite-gentle",
                },
        });
      }
    });
  return queue;
}
