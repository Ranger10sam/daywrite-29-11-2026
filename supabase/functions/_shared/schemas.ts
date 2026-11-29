import { z } from 'zod';

export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
});
export const goalSchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(['fitness', 'learning', 'reading', 'creativity', 'career', 'personal', 'custom']),
  targetValue: z.number().positive().max(1000000000),
  currentValue: z.number().nonnegative().max(1000000000),
  unit: z.string().trim().min(1).max(40),
  startDate: date,
  targetDate: date,
  sessionMinutes: z.number().int().min(1).max(480),
  sessionQuantity: z.number().positive().max(1000000000).optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  allowedDates: z.array(date).max(7).optional(),
  timezone: z.string().max(100).refine(value => {
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
  }),
}).strict().refine(value => value.targetDate >= value.startDate, 'Target date must follow start date.')
  .refine(value => (Date.parse(`${value.targetDate}T12:00:00Z`) - Date.parse(`${value.startDate}T12:00:00Z`)) / 86400000 < 3660, 'Choose a planning window of at most 3660 calendar dates (start and target included).')
  .refine(value => value.allowedDates !== undefined || value.weekdays.length > 0, 'Provide scheduled dates or available weekdays.');
export const planningRequestSchema = z.object({
  journeyId: z.uuid().optional(),
  goal: goalSchema,
}).strict();
export const planSchema = z.object({
  source: z.enum(['mock', 'remote']),
  summary: z.string().min(1).max(2000),
  milestones: z.array(z.object({ title: z.string().min(1).max(160), targetValue: z.number().positive().max(1000000000) }).strict()).min(1).max(12),
  missions: z.array(z.object({
    title: z.string().min(1).max(160), scheduledDate: date,
    expectedMinutes: z.number().int().min(1).max(480),
    targetQuantity: z.number().nonnegative().max(1000000000), unit: z.string().min(1).max(40),
  }).strict()).max(7),
  recommendations: z.array(z.object({
    kind: z.enum(['shorter', 'recovery', 'maintain', 'reschedule', 'extend', 'lighter', 'pause']),
    reason: z.string().min(1).max(1000), sessionMinutes: z.number().int().min(1).max(480).optional(), targetDate: date.optional(),
  }).strict()).max(5),
}).strict();
export type Goal = z.infer<typeof goalSchema>;
export type Plan = z.infer<typeof planSchema>;

const payload = z.record(z.string(), z.unknown());
export const operationSchema = z.object({
  id: z.uuid(), entity: z.enum(['journeys','mission_occurrences','progress_entries','journey_notes','user_preferences','plan_revisions']),
  recordId: z.uuid(), kind: z.enum(['upsert', 'delete']), baseVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), payload,
}).strict().superRefine((op, ctx) => {
  if (op.entity !== 'user_preferences' && op.payload.id !== op.recordId) ctx.addIssue({ code: 'custom', message: 'Record identity does not match.' });
  if (['mission_occurrences','progress_entries','journey_notes','plan_revisions'].includes(op.entity) && !z.uuid().safeParse(op.payload.journeyId).success) ctx.addIssue({ code: 'custom', message: 'Journey identity is required.' });
  if (op.entity === 'journeys' && (!z.uuid().safeParse(op.payload.ownerId).success || !z.string().min(1).max(160).safeParse(op.payload.title).success)) ctx.addIssue({ code: 'custom', message: 'Invalid journey.' });
  if (op.entity === 'progress_entries' && (!z.number().finite().min(-1000000000).max(1000000000).safeParse(op.payload.value).success || !z.number().nonnegative().finite().max(1440).safeParse(op.payload.minutes).success)) ctx.addIssue({ code: 'custom', message: 'Invalid progress entry.' });
  if (op.entity === 'journey_notes' && !z.string().max(20000).safeParse(op.payload.text).success) ctx.addIssue({ code: 'custom', message: 'Invalid note.' });
});
export const syncSchema = z.object({
  operations: z.array(operationSchema).max(50), cursor: z.string().regex(/^\d{1,18}$/).default('0'),
}).strict();
