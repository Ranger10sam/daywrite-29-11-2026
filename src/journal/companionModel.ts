import { z } from "zod";

// Optional entry metadata keeps these features removable without rewriting journals.
export const SpaceSchema = z.object({
  title: z.string().trim().min(1).max(120),
  cue: z.string().max(250),
  kind: z.enum(["habit", "once"]),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  notify: z.boolean(),
  active: z.boolean(),
  icon: z.enum(["walk", "book", "water", "music", "plant", "sun"]).optional(),
  target: z.string().trim().max(80).optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
});
export const CompanionResponseSchema = z.object({
  suggestion: z
    .object({
      title: z.string().min(1).max(120),
      reason: z.string().max(400),
      cue: z.string().max(250),
    })
    .nullable(),
  matches: z
    .array(z.object({ id: z.uuid(), evidence: z.string().min(1).max(300) }))
    .max(5),
  revisit: z
    .object({
      text: z.string().max(600),
      entryIds: z.array(z.uuid()).min(1).max(3),
    })
    .nullable(),
});
export const CompanionContextSchema = z.object({
  spaces: z
    .array(
      z.object({
        id: z.uuid(),
        title: z.string().max(120),
        cue: z.string().max(250),
        done: z.boolean().optional(),
        eligible: z.boolean().optional(),
      }),
    )
    .max(30),
  pages: z
    .array(
      z.object({
        id: z.uuid(),
        date: z.iso.date(),
        title: z.string().max(120),
        summary: z.string().max(400),
      }),
    )
    .max(12),
});
export type Space = z.infer<typeof SpaceSchema>;
export type CompanionResponse = z.infer<typeof CompanionResponseSchema>;
