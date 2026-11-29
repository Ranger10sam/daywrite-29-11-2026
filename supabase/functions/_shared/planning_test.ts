import { featurePlan, mockPlan, scheduledDates } from './planning.ts';
import { goalSchema, operationSchema, planSchema, planningRequestSchema } from './schemas.ts';

function assert(value: unknown, message = 'Assertion failed'): asserts value {
  if (!value) throw new Error(message);
}
const goal = goalSchema.parse({ title: 'Read twelve books', category: 'reading', currentValue: 2, targetValue: 12, unit: 'books', startDate: '2026-11-01', targetDate: '2027-01-31', sessionMinutes: 20, weekdays: [0, 2, 4], timezone: 'Asia/Kolkata' });
Deno.test('rules planner is deterministic, schema-valid and bounded to seven scheduled days', () => {
  const a = mockPlan(goal, '2026-11-29');
  const b = mockPlan(goal, '2026-11-29');
  assert(JSON.stringify(a) === JSON.stringify(b));
  assert(planSchema.safeParse(a).success);
  assert(a.source === 'mock' && a.missions.length === 7);
  assert(a.missions.every(m => goal.weekdays.includes(new Date(`${m.scheduledDate}T12:00:00Z`).getUTCDay())));
  assert(a.missions.reduce((sum, m) => sum + m.targetQuantity, 0) <= 10);
});
Deno.test('DST transitions do not change selected calendar weekdays', () => {
  const dates = scheduledDates({ ...goal, startDate: '2026-10-30', targetDate: '2026-11-30', timezone: 'America/New_York', weekdays: [0] }, '2026-10-30');
  assert(dates[0] === '2026-11-01' && dates[1] === '2026-11-08');
});
Deno.test('exact local dates support custom schedules and fractional goals preserve their target', () => {
  const exact = { ...goal, weekdays: [], allowedDates: ['2026-12-02', '2026-12-09'], targetValue: 0.00001, currentValue: 0 };
  const plan = mockPlan(exact, '2026-11-29');
  assert(plan.missions.length === 2 && plan.missions[1].scheduledDate === '2026-12-09');
  assert(plan.milestones.at(-1)?.targetValue === exact.targetValue);
  assert(plan.missions[0].targetQuantity > 0);
});
Deno.test('planning window is bounded and accepted workload overrides produce real bounded missions', () => {
  assert(!goalSchema.safeParse({ ...goal, targetDate: '9999-12-31' }).success);
  const plan = mockPlan({ ...goal, sessionQuantity: 4, currentValue: 2, targetValue: 12 }, '2026-11-29');
  assert(plan.missions.length === 3);
  assert(plan.missions[0].targetQuantity === 4 && plan.missions[2].targetQuantity === 2);
  assert(plan.missions.reduce((sum, m) => sum + m.targetQuantity, 0) === 10);
});
Deno.test('completed goal produces no missions, missed sessions suggest lower effort', () => {
  assert(mockPlan({ ...goal, currentValue: 12 }, '2026-11-29').missions.length === 0);
  const plan = mockPlan(goal, '2026-11-29', { completed: 1, missed: 3 });
  assert(plan.recommendations[0].kind === 'shorter');
  assert((plan.recommendations[0].sessionMinutes ?? 99) < goal.sessionMinutes);
});
Deno.test('rescue options preserve target and bound effort; reports use deterministic arithmetic', () => {
  const base = mockPlan(goal, '2026-11-29');
  const rescue = featurePlan(base, 'rescue-journey', goal, '2026-11-29', { completed: 2, missed: 3 });
  assert(rescue.recommendations.length === 4 && rescue.recommendations.some(r => r.kind === 'pause'));
  assert(rescue.missions.every(m => m.expectedMinutes < goal.sessionMinutes));
  assert(rescue.milestones.at(-1)?.targetValue === goal.targetValue);
  const report = featurePlan(base, 'analyze-progress', goal, '2026-11-29', { completed: 2, missed: 3 });
  assert(report.summary.includes('2 of 12 books') && report.missions.length === 0);
});
Deno.test('invalid dates, NaN, impossible metrics and injected extra fields are rejected', () => {
  assert(!goalSchema.safeParse({ ...goal, targetDate: '2026-02-30' }).success);
  assert(!goalSchema.safeParse({ ...goal, currentValue: NaN }).success);
  assert(!goalSchema.safeParse({ ...goal, targetValue: -1 }).success);
  assert(!planningRequestSchema.safeParse({ goal, ownerId: 'forged' }).success);
});
Deno.test('sync validates record identity and child ownership identifiers', () => {
  assert(!operationSchema.safeParse({ id: crypto.randomUUID(), entity: 'journey_notes', recordId: crypto.randomUUID(), kind: 'upsert', baseVersion: 0, payload: { id: crypto.randomUUID(), text: 'note', journeyId: 'not-a-uuid' } }).success);
  assert(!operationSchema.safeParse({ id: crypto.randomUUID(), entity: 'user_entitlements', recordId: crypto.randomUUID(), kind: 'upsert', baseVersion: 0, payload: { active: true } }).success);
});
