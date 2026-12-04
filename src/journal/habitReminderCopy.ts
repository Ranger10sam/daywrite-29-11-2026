import type { Space } from "./companionModel";

type ReminderDetails = Pick<
  Space,
  "title" | "cue" | "target" | "kind" | "time"
>;

export function habitReminderCopy(space: ReminderDetails) {
  const singleLine = (text: string) => text.trim().replace(/\s+/g, " ");
  const cue = singleLine(space.cue);
  const target = singleLine(space.target ?? "");
  const details = [cue, target].filter(Boolean);
  return {
    title: singleLine(space.title),
    body: details.length
      ? details.join(" · ")
      : `${space.kind === "once" ? "One-time reminder" : "Habit reminder"} · ${space.time}`,
  };
}
