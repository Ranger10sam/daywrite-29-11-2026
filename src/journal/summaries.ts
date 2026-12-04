import { useDaywriteStore } from "../store/useDaywriteStore";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { DailyReflectionSchema } from "./model";
import { useJournal } from "./store";
import { summarizeDay } from "./service";
import { dayRevision, recapsEnabled, retryDelay } from "./daily";
import { localDate } from "../core/schedule";
import { getAccountGeneration } from "../services/auth/context";
import { requireSupabase } from "../services/auth/client";

const pending = new Set<string>();
const failures = new Map<string, { count: number; at: number }>();

export const MAX_AUTOMATIC_ATTEMPTS = 4;

/** Milliseconds until an automatic retry is allowed; null when retries are exhausted. */
export function automaticRetryWait(
  owner: string,
  date: string,
  now = Date.now(),
) {
  const failure = failures.get(`${owner}:${date}`);
  if (!failure) return 0;
  if (failure.count >= MAX_AUTOMATIC_ATTEMPTS) return null;
  return Math.max(0, failure.at + retryDelay(failure.count) - now);
}

/** Automatic recaps run silently only when remote AI and a matching cloud session exist. */
export async function canAutoSummarize(owner: string) {
  if (process.env.EXPO_PUBLIC_AI_MODE !== "remote") return false;
  try {
    const { data } = await requireSupabase().auth.getSession();
    return data.session?.user.id === owner;
  } catch {
    return false;
  }
}

export function resetSummaryFailures() {
  failures.clear();
}

export async function generateDailySummary(
  owner: string,
  date: string,
  automatic = false,
): Promise<boolean> {
  const generation = getAccountGeneration();
  const key = `${owner}:${date}`;
  if (pending.has(key) || useJournal.getState().summarizing) return false;
  pending.add(key);
  useJournal.setState({ summarizing: date, summaryError: "" });
  try {
    const app = useDaywriteStore.getState();
    const timezone = app.data.preferences.timezone;
    if (app.data.ownerId !== owner || useJournal.getState().owner !== owner)
      throw new Error("Your account changed.");
    if (date >= localDate(new Date(), timezone))
      throw new Error("This day has not ended yet in your timezone.");
    const entries = useJournal
      .getState()
      .entries.filter((entry) => entry.date === date);
    const revision = dayRevision(entries);
    const canContinue = () => {
      const state = useDaywriteStore.getState();
      return (
        state.data.ownerId === owner &&
        getAccountGeneration() === generation &&
        (!automatic ||
          recapsEnabled(state.data.preferences.journalSummaryConsent))
      );
    };
    // Use the scheduled recap only when its source moments still match this device.
    let prepared;
    if (await canAutoSummarize(owner)) {
      const row = await requireSupabase()
        .from("journal_daily_reflections")
        .select("source_hash,reflection")
        .eq("owner_id", owner)
        .eq("journal_date", date)
        .eq("timezone", timezone)
        .abortSignal(AbortSignal.timeout(8000))
        .maybeSingle();
      const inputs = [...entries]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((e) => [e.id, e.text, e.mood]);
      const hash = bytesToHex(
        sha256(new TextEncoder().encode(JSON.stringify(inputs))),
      );
      if (row.data?.source_hash === hash)
        prepared = DailyReflectionSchema.safeParse(row.data.reflection).data;
    }
    if (!canContinue()) return false;
    const result =
      prepared ??
      (await summarizeDay(entries, date, owner, timezone, canContinue));
    const current = useDaywriteStore.getState();
    if (!canContinue()) return false;
    if (
      current.data.preferences.timezone !== timezone ||
      dayRevision(
        useJournal.getState().entries.filter((entry) => entry.date === date),
      ) !== revision
    )
      throw new Error(
        "These moments changed while reflecting. Please generate the recap again.",
      );
    await useJournal.getState().saveSummary({
      ...result,
      ownerId: owner,
      date,
      timezone,
      revision,
      createdAt: new Date().toISOString(),
    });
    failures.delete(key);
    return true;
  } catch (error) {
    const previous = failures.get(key);
    failures.set(key, { count: (previous?.count ?? 0) + 1, at: Date.now() });
    if (
      useJournal.getState().owner === owner &&
      getAccountGeneration() === generation
    )
      useJournal.setState({
        summaryError:
          error instanceof Error
            ? error.message
            : "The daily reflection could not be generated. Try again from Insights.",
      });
    return false;
  } finally {
    pending.delete(key);
    if (
      useJournal.getState().owner === owner &&
      getAccountGeneration() === generation
    )
      useJournal.setState({ summarizing: null });
  }
}
