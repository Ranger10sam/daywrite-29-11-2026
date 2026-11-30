import { z } from "zod";
import { PlanSchema, DateSchema } from "./schema";
import { mockPlan } from "./engine";
import { usesWholeUnits } from "./measurement";
import {
  isScheduled,
  localDate,
  scheduledDates,
  stableOccurrenceId,
} from "./schedule";
import type { Journey } from "./types";

export const GatewayPlanSchema = z.object({
  source: z.enum(["mock", "remote"]),
  summary: z.string().min(1).max(2000),
  milestones: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        targetValue: z.number().finite().positive(),
      }),
    )
    .min(1)
    .max(20),
  missions: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        scheduledDate: DateSchema,
        expectedMinutes: z.number().int().min(1).max(480),
        targetQuantity: z.number().finite().nonnegative(),
        unit: z.string().min(1).max(40),
      }),
    )
    .max(7),
  recommendations: z
    .array(
      z.object({
        kind: z.string().max(100),
        reason: z.string().max(1000),
        sessionMinutes: z.number().int().min(1).max(480).optional(),
        targetDate: DateSchema.optional(),
      }),
    )
    .max(10),
});
/** Bound provider suggestions to the actual goal before a plan can be saved. */
export function mapGatewayPlan(response: unknown, journey: Journey) {
  const plan = GatewayPlanSchema.parse(response);
  const whole = usesWholeUnits(journey);
  if (whole && plan.source === "mock") return mockPlan(journey);
  const dates = new Set(plan.missions.map((m) => m.scheduledDate));
  if (
    dates.size !== plan.missions.length ||
    plan.missions.some(
      (m) =>
        !isScheduled(
          m.scheduledDate,
          journey.startDate,
          journey.targetDate,
          journey.schedule,
        ) ||
        m.unit !== journey.unit ||
        (whole && !Number.isInteger(m.targetQuantity)) ||
        m.targetQuantity >
          Math.max(0, journey.targetValue - journey.currentValue),
    )
  )
    throw new Error("The planner returned an invalid schedule or measurement.");
  if (
    plan.milestones.some((m, i) =>
      m.targetValue > journey.targetValue ||
      (whole && !Number.isInteger(m.targetValue)) ||
      (i > 0 && m.targetValue <= plan.milestones[i - 1]!.targetValue),
    ) ||
    plan.milestones.at(-1)!.targetValue !== journey.targetValue
  )
    throw new Error("The planner changed your goal target.");
  return PlanSchema.parse({
    source: plan.source === "remote" ? "remote" : "rules",
    summary: plan.summary,
    milestones: plan.milestones.map((m, i) => ({
      ...m,
      id: stableOccurrenceId(journey.id, `milestone-${i}`),
      weight: 1,
      completed: journey.currentValue >= m.targetValue,
    })),
    missions: [...plan.missions].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)).map((m) => ({
      id: stableOccurrenceId(journey.id, m.scheduledDate),
      journeyId: journey.id,
      title: m.title,
      description: `${journey.title}: work at a sustainable pace.`,
      date: m.scheduledDate,
      originalDate: m.scheduledDate,
      minutes: m.expectedMinutes,
      quantity: m.targetQuantity,
      unit: m.unit,
      status: "scheduled",
      actualValue: 0,
      actualMinutes: 0,
      reflection: "",
      source: plan.source === "remote" ? "remote" : "rules",
      scheduledTime: journey.schedule.time,
      timezone: journey.schedule.timezone,
      updatedAt: journey.updatedAt,
      version: 1,
    })),
    estimatedCompletion: journey.targetDate,
  });
}
export function gatewayRequest(journey: Journey) {
  return {
    goal: {
      title: journey.title,
      category: journey.category,
      targetValue: journey.targetValue,
      currentValue: journey.currentValue,
      unit: journey.unit,
      startDate: journey.startDate,
      targetDate: journey.targetDate,
      sessionMinutes: journey.sessionMinutes,
      sessionQuantity: journey.sessionQuantity,
      weekdays:
        journey.schedule.kind === "daily"
          ? [0, 1, 2, 3, 4, 5, 6].filter(
              (d) => !journey.schedule.restDays.includes(d),
            )
          : journey.schedule.weekdays,
      timezone: journey.schedule.timezone,
      allowedDates: scheduledDates(
        journey,
        localDate(new Date(), journey.schedule.timezone),
        7,
      ),
    },
  };
}
export async function planWithFallback(
  journey: Journey,
  remote?: (input: ReturnType<typeof gatewayRequest>) => Promise<unknown>,
) {
  if (!remote) return { plan: mockPlan(journey), fallback: false };
  try {
    return {
      plan: mapGatewayPlan(await remote(gatewayRequest(journey)), journey),
      fallback: false,
    };
  } catch {
    return { plan: mockPlan(journey), fallback: true };
  }
}
