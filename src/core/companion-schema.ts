import { z } from "zod";

const id = z.string().uuid();
const date = z.iso.date();
const amount = z.number().finite().min(0).max(1e9);
export const RoadmapNodeSchema = z.object({
  id,
  parentId: id.optional(),
  title: z.string().trim().min(2).max(200),
  kind: z.enum(["journey", "goal", "checkpoint", "action"]),
  metric: z.enum([
    "cumulative",
    "position",
    "observation",
    "deliverable",
    "children",
  ]),
  aggregation: z
    .enum(["completed_children", "completed_books"])
    .default("completed_children"),
  unit: z.string().trim().min(1).max(40),
  baseline: amount,
  target: amount.positive(),
  direction: z.enum(["increase", "decrease"]).default("increase"),
  deadline: date.optional(),
  startDate: date.optional(),
  deadlineKind: z.enum(["flexible", "fixed"]).default("flexible"),
  weekdays: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .default([1, 2, 3, 4, 5]),
  minutes: z.number().int().min(1).max(480).default(20),
  priority: z.number().int().min(1).max(5).default(3),
  dependencies: z.array(id).max(100).default([]),
  paused: z.boolean().default(false),
});
export const HabitSchema = z.object({
  cue: z.string().max(200).optional(),
  reward: z.string().max(200).optional(),
  scheduleHistory: z
    .array(
      z.object({
        from: date,
        until: date,
        frequency: z.enum(["daily", "weekdays", "weekly"]),
        weekdays: z.array(z.number().int().min(0).max(6)),
        times: z.number().int().min(1).max(7),
        minimum: amount,
        unit: z.enum(["minutes", "occurrences"]),
        nodeIds: z.array(id),
      }),
    )
    .max(1000)
    .optional(),
  effectiveFrom: date.optional(),
  id,
  title: z.string().trim().min(2).max(200),
  nodeIds: z.array(id).max(100),
  frequency: z.enum(["daily", "weekdays", "weekly"]),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  times: z.number().int().min(1).max(7),
  minimum: amount,
  stretch: amount.optional(),
  unit: z.enum(["minutes", "occurrences"]),
  start: date,
});
export const ContributionSchema = z.object({
  nodeId: id,
  mode: z.enum(["delta", "absolute", "reread", "observation", "complete"]),
  value: amount,
  unit: z.string().min(1).max(40),
});
export const ActivitySchema = z.object({
  experience: z
    .object({
      title: z.string().min(1).max(200),
      place: z.string().max(200).optional(),
    })
    .optional(),
  id,
  date,
  minutes: z.number().finite().min(0).max(1440).optional(),
  note: z.string().max(3000).default(""),
  contributions: z.array(ContributionSchema).max(30),
  habitIds: z.array(id).max(30),
  supersedes: id.optional(),
  voided: z.boolean().default(false),
});
export const CheckInSchema = z.object({
  id,
  date,
  mood: z.enum(["low", "okay", "good"]).optional(),
  energy: z.enum(["low", "medium", "high"]).optional(),
  availableMinutes: z.number().int().min(0).max(1440).optional(),
  note: z.string().max(3000).default(""),
});
export const BreakSchema = z
  .object({ id, nodeId: id, start: date, end: date.optional() })
  .refine((b) => !b.end || b.end >= b.start, "Break end must follow its start");
export const CompanionSettingsSchema = z.object({
  dailyMinutes: z.number().int().min(0).max(1440).default(45),
  coaching: z.enum(["gentle", "direct", "minimal"]).default("gentle"),
  personalize: z.boolean().default(true),
  useCheckIns: z.boolean().default(false),
  shareCheckInsWithAI: z.boolean().default(false),
  retainTranscript: z.boolean().default(false),
  dismissedNodeIds: z.array(id).max(10000).default([]),
});
export const CompanionContentSchema = z.object({
  version: z.literal(2).default(2),
  revision: z.number().int().nonnegative().default(0),
  nodes: z.array(RoadmapNodeSchema).max(10000).default([]),
  habits: z.array(HabitSchema).max(10000).default([]),
  activities: z.array(ActivitySchema).max(200000).default([]),
  checkIns: z.array(CheckInSchema).max(100000).default([]),
  breaks: z.array(BreakSchema).max(10000).default([]),
  settings: CompanionSettingsSchema.default(() =>
    CompanionSettingsSchema.parse({}),
  ),
  appliedIds: z.array(id).max(200000).default([]),
});
export const CompanionSchema = CompanionContentSchema.extend({
  serverVersion: z.number().int().nonnegative().default(0),
  dirty: z.boolean().default(false),
  history: z
    .array(
      z.object({
        id,
        revision: z.number().int().positive(),
        label: z.string().max(300),
        before: z.string().max(20_000_000),
        undone: z.boolean().default(false),
      }),
    )
    .max(20)
    .default([]),
});
export const OperationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("node"), value: RoadmapNodeSchema }),
  z.object({ type: z.literal("habit"), value: HabitSchema }),
  z.object({ type: z.literal("activity"), value: ActivitySchema }),
  z.object({ type: z.literal("checkin"), value: CheckInSchema }),
  z.object({ type: z.literal("break"), value: BreakSchema }),
  z.object({ type: z.literal("settings"), value: CompanionSettingsSchema }),
  z.object({ type: z.literal("delete-checkins") }),
]);
export const ProposalSchema = z.object({
  id,
  ownerId: id,
  baseRevision: z.number().int().nonnegative(),
  source: z.enum(["mock", "remote", "manual"]),
  text: z.string().max(8000),
  summary: z.string().min(1).max(3000),
  questions: z.array(z.string().max(500)).max(15),
  operations: z.array(OperationSchema).max(60),
});
export type Companion = z.infer<typeof CompanionSchema>;
export type RoadmapNode = z.infer<typeof RoadmapNodeSchema>;
export type Activity = z.infer<typeof ActivitySchema>;
export type Habit = z.infer<typeof HabitSchema>;
export type Proposal = z.infer<typeof ProposalSchema>;
export type Operation = z.infer<typeof OperationSchema>;
export const emptyCompanion = (): Companion => CompanionSchema.parse({});
