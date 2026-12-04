import { z } from "zod";
import { invokeAuthenticated } from "../services/api";
import {
  DailyReflectionSchema,
  JournalAIResponseSchema,
  type Entry,
} from "./model";
import { reflectionBatches } from "./daily";
import { companionContext } from "./companion";
import { normalizeTags } from "./tags";
import { useJournal } from "./store";
const allowanceSchema = z.object({
  paid: z.boolean(),
  remaining: z.number().int().nonnegative(),
  resets_at: z.iso.datetime({ offset: true }),
});

export const AIUsageSchema = z.object({
  allowances: z.array(z.object({
    paid: z.boolean(),
    feature: z.enum(["moment", "week", "day", "email"]),
    enabled: z.boolean(),
    period: z.enum(["day", "week"]),
    limit_count: z.number().int().positive().nullable(),
    used: z.number().int().nonnegative(),
    remaining: z.number().int().nonnegative().nullable(),
    resets_at: z.iso.datetime({ offset: true }),
  })).length(4).refine(
    (items) => new Set(items.map((item) => item.feature)).size === 4,
    "Each AI feature must have one allowance.",
  ),
});

export function readAIUsage(owner: string) {
  return invokeAuthenticated("interpret-journal", { mode: "usage" }, AIUsageSchema, owner);
}

export function readReflectionAllowance(owner: string) {
  return invokeAuthenticated("interpret-journal", { mode: "allowance" }, allowanceSchema, owner);
}

export async function reflect(
  text: string,
  date: string,
  owner: string,
  mood: Entry["mood"],
  timezone: string,
  tags: string[] = [],
) {
  if (process.env.EXPO_PUBLIC_AI_MODE !== "remote")
    throw new Error(
      "AI is off in local mode. You can save your reflection privately, or run dev:e2e for real AI.",
    );
  const { entries, habitRecords } = useJournal.getState();
  return invokeAuthenticated(
    "interpret-journal",
    {
      text,
      date,
      mood,
      timezone,
      tags: normalizeTags(tags),
      existingTags: [
        ...new Set(
          entries
            .filter((e) => e.ownerId === owner && e.source === "ai")
            .flatMap((e) => normalizeTags(e.tags || [])),
        ),
      ].slice(0, 80),
      context: companionContext(entries, owner, date, habitRecords),
    },
    JournalAIResponseSchema,
    owner,
  );
}
export async function summarizeDay(
  entries: Entry[],
  date: string,
  owner: string,
  timezone: string,
  canContinue: () => boolean = () => true,
) {
  if (process.env.EXPO_PUBLIC_AI_MODE !== "remote")
    throw new Error("Daily AI reflections need remote AI mode and sign-in.");
  if (!entries.length)
    throw new Error("There are no moments to summarize for this day.");
  const batches = reflectionBatches(
    entries.map((entry) => ({
      text: entry.text,
      mood: entry.mood,
      createdAt: entry.createdAt,
    })),
  );
  let results = [];
  for (const batch of batches) {
    if (!canContinue())
      throw new Error(
        "Daily reflection stopped because your account or sharing preference changed.",
      );
    results.push(
      await invokeAuthenticated(
        "summarize-journal",
        { mode: "entries", entries: batch, date, timezone },
        DailyReflectionSchema,
        owner,
      ),
    );
  }
  while (results.length > 1) {
    const combined = [];
    for (const batch of reflectionBatches(results)) {
      if (!canContinue())
        throw new Error(
          "Daily reflection stopped because your account or sharing preference changed.",
        );
      combined.push(
        await invokeAuthenticated(
          "summarize-journal",
          { mode: "combine", reflections: batch, date, timezone },
          DailyReflectionSchema,
          owner,
        ),
      );
    }
    results = combined;
  }
  return results[0]!;
}
