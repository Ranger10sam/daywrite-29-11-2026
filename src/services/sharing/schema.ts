import { z } from "zod";
import { isDate } from "../../core/schedule";

export const achievementSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    achievement: z.string().trim().min(1).max(160),
    currentValue: z.number().finite().nonnegative(),
    targetValue: z.number().finite().nonnegative(),
    unit: z.string().max(40),
    date: z.string().refine(isDate),
    displayName: z.string().max(80).default(""),
    theme: z.enum(["mint", "midnight"]).default("mint"),
    includeProgress: z.boolean().default(true),
  })
  .strict()
  .refine((card) => !card.includeProgress || card.targetValue > 0, {
    message: "A positive target is required when sharing progress.",
  });
export type AchievementCard = z.input<typeof achievementSchema>;
export function achievementShareText(input: AchievementCard): string {
  const card = achievementSchema.parse(input);
  return [
    card.achievement,
    card.title,
    ...(card.includeProgress
      ? [`${card.currentValue} / ${card.targetValue} ${card.unit}`]
      : []),
    `${card.displayName ? `${card.displayName} · ` : ""}${card.date}`,
    "DayWrite · One Day Closer · https://formabit.in",
  ].join("\n");
}
