import { z } from "zod";
import { CompanionSchema } from "./companion-schema";
import { daysBetween, isDate } from "./schedule";

export const DateSchema = z
  .string()
  .refine(isDate, "Use a real date in YYYY-MM-DD format");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const weekday = z.number().int().min(0).max(6);
const finitePositive = z.number().finite().positive().max(1_000_000_000);
export const ScheduleSchema = z
  .object({
    kind: z.enum(["daily", "weekdays", "everyN", "weeklyFrequency", "dates"]),
    weekdays: z.array(weekday).max(7),
    everyN: z.number().int().min(1).max(365),
    weeklyFrequency: z.number().int().min(1).max(7),
    dates: z.array(DateSchema).max(3660),
    restDays: z.array(weekday).max(7),
    breaks: z
      .array(
        z
          .object({ start: DateSchema, end: DateSchema })
          .refine((b) => b.start <= b.end, "Break end must follow start"),
      )
      .max(100),
    time,
    timezone: z
      .string()
      .min(1)
      .max(100)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }, "Invalid timezone"),
  })
  .superRefine((s, ctx) => {
    if (
      s.kind === "weekdays" &&
      !s.weekdays.some((d) => !s.restDays.includes(d))
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose at least one available weekday",
      });
    if (s.kind === "dates" && s.dates.length === 0)
      ctx.addIssue({ code: "custom", message: "Choose at least one date" });
    if (s.restDays.length === 7)
      ctx.addIssue({
        code: "custom",
        message: "Keep at least one available day",
      });
    if (
      s.kind === "weeklyFrequency" &&
      [0, 1, 2, 3, 4, 5, 6].filter(
        (day) =>
          !s.restDays.includes(day) &&
          (!s.weekdays.length || s.weekdays.includes(day)),
      ).length < s.weeklyFrequency
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Choose enough available weekdays for the requested weekly frequency.",
      });
  });
export const JourneyFieldsSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().max(3000),
  category: z.enum([
    "fitness",
    "learning",
    "reading",
    "creativity",
    "career",
    "personal",
    "custom",
  ]),
  startDate: DateSchema,
  targetDate: DateSchema,
  currentValue: z.number().finite().nonnegative().max(1_000_000_000),
  targetValue: finitePositive,
  unit: z.string().trim().min(1).max(40),
  measurement: z.enum([
    "quantity",
    "duration",
    "distance",
    "completion",
    "modules",
    "frequency",
    "custom",
  ]),
  difficulty: z.enum(["gentle", "balanced", "focused"]),
  sessionMinutes: z.number().int().min(1).max(480),
  sessionQuantity: finitePositive.optional(),
  schedule: ScheduleSchema,
});
export const JourneyInputSchema = JourneyFieldsSchema.refine(
  (j) => j.targetDate >= j.startDate,
  "Deadline must follow start date",
)
  .refine(
    (j) => j.currentValue <= j.targetValue,
    "Current progress cannot exceed the target at creation",
  )
  .refine(
    (j) => daysBetween(j.startDate, j.targetDate) < 3660,
    "Choose a deadline within 10 years of the start date.",
  );
export const MilestoneSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200),
  targetValue: finitePositive,
  weight: finitePositive,
  completed: z.boolean(),
});
export const JourneySchema = JourneyFieldsSchema.extend({
  id: z.string().uuid(),
  ownerId: z.string().uuid(),
  status: z.enum(["active", "paused", "completed", "archived"]),
  initialValue: z.number().finite().nonnegative(),
  milestones: z.array(MilestoneSchema).max(100),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
  version: z.number().int().positive(),
})
  .refine((j) => j.targetDate >= j.startDate, "Deadline must follow start date")
  .refine(
    (j) => daysBetween(j.startDate, j.targetDate) < 3660,
    "Choose a deadline within 10 years of the start date.",
  );
export const MissionSchema = z.object({
  id: z.string().uuid(),
  journeyId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(2000),
  date: DateSchema,
  originalDate: DateSchema,
  minutes: z.number().finite().positive().max(480),
  quantity: z.number().finite().nonnegative(),
  unit: z.string().min(1).max(40),
  status: z.enum([
    "scheduled",
    "in_progress",
    "partial",
    "completed",
    "skipped",
    "rescheduled",
  ]),
  actualValue: z.number().finite().nonnegative(),
  actualMinutes: z.number().finite().nonnegative(),
  reflection: z.string().max(3000),
  source: z.enum(["rules", "remote"]),
  updatedAt: z.string().datetime({ offset: true }),
  version: z.number().int().positive(),
  moveHistory: z
    .array(
      z.object({
        id: z.string().uuid(),
        from: DateSchema,
        to: DateSchema,
        reason: z.string().max(3000),
        createdAt: z.string().datetime({ offset: true }),
      }),
    )
    .max(10000)
    .optional(),
  retiredBySchedule: z.boolean().optional(),
  scheduledTime: time.optional(),
  timezone: z.string().max(100).optional(),
});
export const ProgressEntrySchema = z.object({
  id: z.string().uuid(),
  journeyId: z.string().uuid(),
  missionId: z.string().uuid().optional(),
  value: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
  minutes: z.number().finite().nonnegative().max(1440),
  date: DateSchema,
  createdAt: z.string().datetime({ offset: true }),
  reason: z.string().max(500),
});
export const NoteSchema = z.object({
  id: z.string().uuid(),
  journeyId: z.string().uuid(),
  text: z.string().trim().min(1).max(20000),
  kind: z.enum(["reflection", "obstacle", "win", "lesson", "note"]),
  mood: z.enum(["low", "okay", "great"]).optional(),
  excludeFromAI: z.boolean(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
  version: z.number().int().positive(),
});
export const PreferencesSchema = z.object({
  onboarded: z.boolean(),
  displayName: z.string().max(80),
  theme: z.enum(["mint", "midnight", "sunrise", "sage", "aurora"]),
  appearance: z.enum(["system", "light", "dark"]).optional(),
  journalSummaryConsent: z.boolean().optional(),
  journalWeeklyConsent: z.boolean().optional(),
  reducedMotion: z.boolean(),
  analyticsConsent: z.boolean(),
  personalization: z.boolean(),
  timezone: ScheduleSchema.shape.timezone,
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  planningTime: time,
  reminderTime: time,
  coachingStyle: z.enum(["gentle", "direct"]),
  notifications: z.boolean(),
  reminderCategories: z.object({
    mission: z.boolean(),
    incomplete: z.boolean(),
    milestone: z.boolean(),
    reflection: z.boolean(),
    rescue: z.boolean(),
    celebration: z.boolean(),
  }),
  quietHours: z.object({ start: time, end: time }),
  freeEditableJourneyIds: z.array(z.string().uuid()).max(4),
  widgetJourneyId: z.string().uuid().nullable().default(null),
  dismissedRecommendationKeys: z
    .array(z.string().max(200))
    .max(500)
    .default([]),
});
export const RevisionSchema = z.object({
  id: z.string().uuid(),
  journeyId: z.string().uuid(),
  kind: z.string().max(100),
  before: JourneySchema,
  after: JourneySchema,
  createdAt: z.string().datetime({ offset: true }),
  revertedAt: z.string().datetime({ offset: true }).optional(),
});
export const BackupSchema = z
  .object({
    companion: CompanionSchema.optional(),
    schemaVersion: z.union([z.literal(1), z.literal(2)]),
    ownerId: z.string().uuid(),
    journeys: z.array(JourneySchema).max(10000),
    missions: z.array(MissionSchema).max(200000),
    progressEntries: z.array(ProgressEntrySchema).max(200000),
    notes: z.array(NoteSchema).max(100000),
    revisions: z.array(RevisionSchema).max(10000),
    preferences: PreferencesSchema,
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strip();
export const PlanSchema = z.object({
  source: z.enum(["rules", "remote"]),
  summary: z.string().min(1).max(2000),
  milestones: z.array(MilestoneSchema).min(1).max(20),
  missions: z.array(MissionSchema).max(7),
  estimatedCompletion: DateSchema,
});
export const OutboxSchema = z.object({
  id: z.string().uuid(),
  entity: z.enum([
    "journeys",
    "mission_occurrences",
    "progress_entries",
    "journey_notes",
    "user_preferences",
    "plan_revisions",
  ]),
  entityId: z.string().uuid(),
  kind: z.enum(["upsert", "delete"]),
  payload: z.record(z.string(), z.unknown()),
  baseVersion: z.number().int().nonnegative(),
  attempts: z.number().int().nonnegative(),
  nextAttemptAt: z.string().datetime({ offset: true }),
  status: z.enum(["pending", "conflict"]),
  error: z.string().max(2000).optional(),
  serverRecord: z.unknown().optional(),
});
export const PersistedDataSchema = BackupSchema.extend({
  outbox: z.array(OutboxSchema).max(500000),
  preferencesVersion: z.number().int().nonnegative().optional(),
  syncCursor: z.string().regex(/^\d+$/).optional(),
  syncTombstoneVersions: z
    .record(z.string().max(100), z.number().int().positive())
    .optional(),
});
export type Plan = z.infer<typeof PlanSchema>;
