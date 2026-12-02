import type { Entry } from "./model";
import type { CompanionResponse } from "./companionModel";
import { habitDefinitions, habitsForDate, type HabitRecord } from "./habits";

// Completions derive from saved pages: one save is atomic, retries cannot double-count.
export function spacesFor(entries: Entry[], owner: string, date: string) {
  return habitsForDate(entries, [], owner, date);
}
export function companionContext(
  entries: Entry[],
  owner: string,
  date: string,
  records: HabitRecord[] = [],
) {
  const scheduled = habitsForDate(entries, records, owner, date);
  const scheduledIds = new Set(scheduled.map((item) => item.id));
  return {
    spaces: [
      ...scheduled
        .sort((a, b) => Number(a.done) - Number(b.done))
        .map(({ id, title, cue, done }) => ({ id, title, cue, done })),
      ...habitDefinitions(entries, records, owner)
        .filter((item) => !item.archivedOn && !scheduledIds.has(item.id))
        .map(({ id, space }) => ({
          id,
          title: space.title,
          cue: space.cue,
          eligible: false,
        })),
    ].slice(0, 30),
    pages: entries
      .filter((e) => e.ownerId === owner && e.source === "ai" && e.date <= date)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 12)
      .map(({ id, date, title, summary }) => ({
        id,
        date,
        title,
        summary: summary.slice(0, 400),
      })),
  };
}
// Reject invented IDs and unsupported evidence before showing AI proposals.
export function groundedCompanion(
  result: CompanionResponse | undefined,
  context: ReturnType<typeof companionContext>,
  text: string,
) {
  if (!result) return null;
  const normalized = text.toLocaleLowerCase();
  const ids = new Set(
    context.spaces
      .filter(
        (s) =>
          !("done" in s && s.done) &&
          !("eligible" in s && s.eligible === false),
      )
      .map((s) => s.id),
  );
  const pages = new Set(context.pages.map((e) => e.id));
  const matches = result.matches.filter(
    (m, i, all) =>
      ids.has(m.id) &&
      normalized.includes(m.evidence.toLocaleLowerCase()) &&
      !/\b(didn.t|did not|haven.t|have not|never|tomorrow|will|plan to|want to|going to)\b/i.test(
        text
          .split(/[.!?\n]/)
          .find((sentence) =>
            sentence
              .toLocaleLowerCase()
              .includes(m.evidence.toLocaleLowerCase()),
          ) || m.evidence,
      ) &&
      all.findIndex((x) => x.id === m.id) === i,
  );
  return {
    suggestion:
      matches.length ||
      context.spaces.some(
        (space) =>
          space.title.trim().toLowerCase() ===
          result.suggestion?.title.trim().toLowerCase(),
      )
        ? null
        : result.suggestion,
    matches,
    revisit:
      result.revisit && result.revisit.entryIds.every((id) => pages.has(id))
        ? result.revisit
        : null,
  };
}
