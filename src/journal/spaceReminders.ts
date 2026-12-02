import { Platform } from "react-native";
import type { Entry } from "./model";
import {
  habitCompletion,
  habitDefinitions,
  isPaused,
  scheduledOn,
  weekdaysOn,
  type HabitRecord,
} from "./habits";
import { shiftDay } from "./metrics";

let revision = 0;
let queue: Promise<unknown> = Promise.resolve();

// Serialize reminder updates so a previous account or pause cannot leave stale alarms.
export function syncSpaceReminders(
  entries: Entry[],
  owner: string,
  today: string,
  records: HabitRecord[] = [],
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
      const definitions = habitDefinitions(entries, records, owner)
        .filter((habit) => habit.space.notify && !habit.archivedOn)
        .slice(0, 30);
      for (const habit of definitions) {
        if (ownRevision !== revision) return;
        const { space } = habit;
        const [hour, minute] = space.time.split(":").map(Number);
        const id = "space:" + owner + ":" + habit.id;
        const channelId = "daywrite-gentle";
        const kind = n.SchedulableTriggerInputTypes;
        const schedule = async (
          suffix: string,
          trigger: import("expo-notifications").SchedulableNotificationTriggerInput,
        ) => {
          if (ownRevision !== revision) return;
          await n.scheduleNotificationAsync({
            identifier: id + suffix,
            content: {
              title: "A little space for you",
              body: "A moment for something that matters to you.",
              data: { kind: "journal-space", owner, entryId: habit.id },
            },
            trigger,
          });
        };
        if (space.kind === "once") {
          const due = new Date(space.date + "T" + space.time + ":00");
          if (
            due.getTime() > Date.now() &&
            scheduledOn(habit, space.date) &&
            !habitCompletion(habit, entries, records, today).done
          )
            await schedule("", { type: kind.DATE, date: due, channelId });
          continue;
        }
        const breakEnd = habit.pauses.find(
          (pause) =>
            pause.from <= today && (!pause.until || today < pause.until),
        )?.until;
        if (isPaused(habit, today) && !breakEnd) continue;
        const launch = breakEnd ?? (habit.date > today ? habit.date : today);
        const days = weekdaysOn(habit, launch);
        // A native repeating alarm has no future start date. Seed the first week
        // after a timed break, then switch back to repeating alarms on app resume.
        if (launch > today) {
          for (let i = 0; i < 14; i++) {
            const day = shiftDay(launch, i);
            if (scheduledOn(habit, day))
              await schedule(":" + day, {
                type: kind.DATE,
                date: new Date(day + "T" + space.time + ":00"),
                channelId,
              });
          }
        } else if (days) {
          for (const day of days)
            await schedule(":" + day, {
              type: kind.WEEKLY,
              weekday: day + 1,
              hour: hour!,
              minute: minute!,
              channelId,
            });
        } else {
          await schedule("", {
            type: kind.DAILY,
            hour: hour!,
            minute: minute!,
            channelId,
          });
        }
      }
    });
  return queue;
}
