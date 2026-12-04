import { z } from "zod";
import {
  SpaceSchema,
  CompanionResponseSchema,
  CompanionContextSchema,
} from "./companionModel.ts";
export const moods = ["joyful", "calm", "neutral", "tense", "low"] as const;
const TimezoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Choose a valid timezone.");
export const ReflectionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  summary: z.string().max(2000),
  mood: z.enum(moods).nullable(),
  emotions: z.array(z.string().max(60)).max(8),
  // Private saves keep the complete entry in What happened without truncation.
  events: z.array(z.string().max(8000)).max(10),
  learnings: z.array(z.string().max(500)).max(8),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
});
export const EntrySchema = ReflectionSchema.extend({
  id: z.uuid(),
  ownerId: z.uuid(),
  date: z.iso.date(),
  createdAt: z.iso.datetime(),
  text: z.string().trim().min(1).max(8000),
  source: z.enum(["manual", "ai"]),
  timezone: TimezoneSchema.optional(),
  space: SpaceSchema.optional(),
  completedSpaceIds: z.array(z.uuid()).max(5).optional(),
  revisit: z
    .object({ text: z.string().max(600), entryIds: z.array(z.uuid()).max(3) })
    .optional(),
});
export const JournalAIResponseSchema = ReflectionSchema.extend({
  relevant: z.boolean(),
  moodCheck: z.string().max(600).nullable(),
  companion: CompanionResponseSchema.optional(),
});
export const DailyReflectionSchema = z.object({
  summary: z.string().trim().min(1).max(4000),
  suggestion: z.string().trim().min(1).max(1000),
});
export const WeeklyReflectionSchema = z.object({
  summary: z.string().trim().min(1).max(1800),
  suggestion: z.string().trim().min(1).max(600),
  adjustment: z
    .object({
      habitId: z.uuid(),
      reason: z.string().trim().min(1).max(350),
      weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    })
    .nullable(),
});
export const WeeklySignalsSchema = z.object({
  days: z
    .array(
      z.object({
        date: z.iso.date(),
        pages: z.number().int().min(1),
        moods: z.array(z.enum(moods)).max(5),
        notes: z.array(z.string().max(240)).max(3),
      }),
    )
    .max(7),
  habits: z
    .array(
      z.object({
        id: z.uuid(),
        title: z.string().max(120),
        planned: z.array(z.iso.date()).max(7),
        done: z.array(z.iso.date()).max(7),
      }),
    )
    .max(30),
});
export const DaySummarySchema = DailyReflectionSchema.extend({
  ownerId: z.uuid(),
  date: z.iso.date(),
  timezone: TimezoneSchema,
  createdAt: z.iso.datetime(),
  revision: z.string(),
});
export type DaySummary = z.infer<typeof DaySummarySchema>;
export const JournalRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(8000),
    date: z.iso.date(),
    mood: z.enum(moods).nullable(),
    timezone: TimezoneSchema,
    context: CompanionContextSchema.optional(),
    tags: z.array(z.string().max(32)).max(12).optional(),
    existingTags: z.array(z.string().max(32)).max(80).optional(),
  })
  .strict();
export type Reflection = z.infer<typeof ReflectionSchema>;
export type Entry = z.infer<typeof EntrySchema>;
export function journalDateAllowed(date: string, today: string, pro: boolean) {
  return (
    z.iso.date().safeParse(date).success &&
    date <= today &&
    (date === today || pro)
  );
}
export function privateReflection(
  text: string,
  mood: Entry["mood"],
): Reflection {
  return {
    title: "A moment from today",
    summary: "",
    mood,
    emotions: mood ? [mood] : [],
    events: text.trim() ? [text.trim()] : [],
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

export const HabitEnhancementSchema = z.object({
  relevant: z.boolean(),
  title: z.string().max(120),
  cue: z.string().max(250),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullable(),
});
