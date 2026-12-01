import { z } from "zod";
export const moods = ["joyful", "calm", "neutral", "tense", "low"] as const;
export const ReflectionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  summary: z.string().max(2000),
  mood: z.enum(moods).nullable(),
  emotions: z.array(z.string().max(60)).max(8),
  events: z.array(z.string().max(500)).max(10),
  learnings: z.array(z.string().max(500)).max(8),
});
export const EntrySchema = ReflectionSchema.extend({
  id: z.uuid(),
  ownerId: z.uuid(),
  date: z.iso.date(),
  createdAt: z.iso.datetime(),
  text: z.string().trim().min(1).max(8000),
  source: z.enum(["manual", "ai"]),
});
export type Reflection = z.infer<typeof ReflectionSchema>;
export type Entry = z.infer<typeof EntrySchema>;
export function privateReflection(
  text: string,
  mood: Entry["mood"],
): Reflection {
  return {
    title:
      text
        .trim()
        .split(/[.!?\n]/)[0]!
        .slice(0, 100) || "A moment from today",
    summary: "",
    mood,
    emotions: [],
    events: [],
    learnings: [],
  };
}
export function monthDates(month: string): (string | null)[] {
  const first = new Date(month + "-01T12:00:00Z");
  const start = (first.getUTCDay() + 6) % 7;
  const count = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return [
    ...Array.from({ length: start }, () => null),
    ...Array.from(
      { length: count },
      (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
}
export function shiftMonth(month: string, delta: number) {
  const d = new Date(month + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}
