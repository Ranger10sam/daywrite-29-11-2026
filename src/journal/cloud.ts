import { getOfflineAccount } from "../services/auth/context";
import { draftStorage } from "../services/drafts";
import { getSupabase } from "../services/auth/client";
import { EntrySchema, type Entry } from "./model";
import { readEntries, removeEntry, writeEntry } from "./repository";
import { HabitRecordSchema, type HabitRecord } from "./habits";
import {
  readHabitRecords,
  removeHabitRecord,
  writeHabitRecord,
} from "./habitRepository";

type RecordBase = { id: string; ownerId: string; date: string };
type Mutation<T> = {
  id: string;
  date: string;
  page: T | null;
  version: number;
};
type CloudRow = { id: string; page: unknown };
let disk: Promise<unknown> = Promise.resolve();
function serial<T>(run: () => Promise<T>) {
  const next = disk.then(run);
  disk = next.catch(() => {});
  return next;
}
async function clientFor(owner: string) {
  const client = getSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.user.id === owner ? client : null;
}

function cloudRecords<T extends RecordBase>(options: {
  queuePrefix: string;
  table: string;
  rpc: string;
  parse: (page: unknown) => T;
  read: (owner: string) => Promise<T[]>;
  write: (page: T) => Promise<unknown>;
  remove: (owner: string, id: string) => Promise<unknown>;
  beforeSend?: (owner: string) => Promise<unknown>;
}) {
  const queueKey = (owner: string) => `${options.queuePrefix}:${owner}`;
  const syncing = new Map<string, Promise<T[] | null>>();
  async function pending(owner: string): Promise<Mutation<T>[]> {
    return JSON.parse((await draftStorage.getItem(queueKey(owner))) ?? "[]");
  }
  // Persist the write intent before touching the device cache. Retries reuse its version.
  async function queueMutation(
    owner: string,
    id: string,
    date: string,
    page: T | null,
  ) {
    if (!getSupabase() || (await getOfflineAccount())?.ownerId !== owner)
      return;
    await serial(async () => {
      const items = await pending(owner);
      const version = Math.max(
        Date.now(),
        (items.find((item) => item.id === id)?.version ?? 0) + 1,
      );
      await draftStorage.setItem(
        queueKey(owner),
        JSON.stringify([
          ...items.filter((item) => item.id !== id),
          { id, date, page, version },
        ]),
      );
    });
  }
  function sync(owner: string): Promise<T[] | null> {
    const existing = syncing.get(owner);
    if (existing) return existing.then(() => sync(owner));
    const task = syncRecords(owner).finally(() => syncing.delete(owner));
    syncing.set(owner, task);
    return task;
  }
  async function syncRecords(owner: string) {
    const client = await clientFor(owner);
    if (!client) return null;
    const sent = await serial(() => pending(owner));
    await options.beforeSend?.(owner);
    for (const item of sent) {
      const { error } = await client
        .rpc(options.rpc, {
          expected_owner: owner,
          page_id: item.id,
          page_date: item.date,
          page_value: item.page,
          version: item.version,
        })
        .abortSignal(AbortSignal.timeout(12000));
      if (error) throw error;
    }
    const rows = new Map<string, CloudRow>();
    for (let start = 0; ; start += 200) {
      const { data, error } = await client
        .from(options.table)
        .select("id,page")
        .eq("owner_id", owner)
        .order("id")
        .range(start, start + 199)
        .abortSignal(AbortSignal.timeout(12000));
      if (error) throw error;
      for (const row of data) rows.set(row.id, row);
      if (data.length < 200) break;
    }
    const local = await options.read(owner);
    const unsynced = new Set(
      (await serial(() => pending(owner))).map((item) => item.id),
    );
    const legacy = local.filter(
      (page) => !rows.has(page.id) && !unsynced.has(page.id),
    );
    for (let start = 0; start < legacy.length; start += 25) {
      const { error } = await client
        .from(options.table)
        .upsert(
          legacy.slice(start, start + 25).map((page) => ({
            owner_id: owner,
            id: page.id,
            journal_date: page.date,
            page,
          })),
          { onConflict: "owner_id,id", ignoreDuplicates: true },
        )
        .abortSignal(AbortSignal.timeout(12000));
      if (error) throw error;
    }
    return serial(async () => {
      if (!(await clientFor(owner))) return null;
      const latest = await pending(owner);
      const acknowledged = new Map(sent.map((item) => [item.id, item.version]));
      const waiting = latest.filter(
        (item) => acknowledged.get(item.id) !== item.version,
      );
      const waitingIds = new Set(waiting.map((item) => item.id));
      const cached = new Map(
        (await options.read(owner)).map((page) => [page.id, page]),
      );
      for (const row of rows.values()) {
        if (waitingIds.has(row.id)) continue;
        const old = cached.get(row.id);
        if (row.page === null) {
          if (old) await options.remove(owner, row.id);
          continue;
        }
        const page = options.parse(row.page);
        if (page.ownerId !== owner || page.id !== row.id)
          throw new Error("Invalid cloud journal record.");
        if (!old || stableRecord(old) !== stableRecord(page))
          await options.write(page);
      }
      await draftStorage.setItem(queueKey(owner), JSON.stringify(waiting));
      return options.read(owner);
    });
  }
  return { sync, queueMutation };
}
function stableRecord(value: unknown): string {
  if (Array.isArray(value))
    return "[" + value.map(stableRecord).join(",") + "]";
  if (value && typeof value === "object") {
    const fields = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return (
      "{" +
      fields
        .map(([key, item]) => JSON.stringify(key) + ":" + stableRecord(item))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value) ?? "null";
}

const habitsCloud = cloudRecords<HabitRecord>({
  queuePrefix: "journal-habits-outbox",
  table: "journal_habit_records",
  rpc: "write_journal_habit_record",
  parse: HabitRecordSchema.parse,
  read: readHabitRecords,
  write: writeHabitRecord,
  remove: removeHabitRecord,
});
export const queueHabitMutation = habitsCloud.queueMutation;
export const syncHabitsCloud = habitsCloud.sync;

const journalCloud = cloudRecords<Entry>({
  queuePrefix: "journal-cloud-outbox",
  table: "journal_cloud_pages",
  rpc: "write_journal_cloud_page",
  parse: EntrySchema.parse,
  read: readEntries,
  write: writeEntry,
  remove: removeEntry,
  // The page outbox snapshot is taken first. Habit records preserving history
  // from those deletions are therefore guaranteed to flush before the tombstones.
  beforeSend: habitsCloud.sync,
});
export const queueJournalMutation = journalCloud.queueMutation;
export const syncJournalCloud = journalCloud.sync;
export async function clearJournalOutboxes(owner: string) {
  await serial(async () => {
    await draftStorage.removeItem(`journal-habits-outbox:${owner}`);
    await draftStorage.removeItem(`journal-cloud-outbox:${owner}`);
  });
}

export async function readJournalProfile(owner: string) {
  const client = await clientFor(owner);
  if (!client) return null;
  const { data, error } = await client
    .from("journal_cloud_profile")
    .select("onboarded,display_name,timezone,recap_email,upgrade_reminders")
    .eq("owner_id", owner)
    .abortSignal(AbortSignal.timeout(8000))
    .maybeSingle();
  if (error) throw error;
  if (data?.onboarded) return data;
  // Accounts with backed-up pages already completed the journal setup.
  const pages = await client
    .from("journal_cloud_pages")
    .select("id")
    .eq("owner_id", owner)
    .not("page", "is", null)
    .limit(1)
    .abortSignal(AbortSignal.timeout(8000));
  if (pages.error) throw pages.error;
  if (pages.data.length) {
    return {
      onboarded: true,
      display_name: data?.display_name ?? "",
      timezone: data?.timezone ?? null,
      upgrade_reminders: data?.upgrade_reminders ?? false,
      recap_email: data?.recap_email ?? false,
    };
  }
  const previous = await client
    .from("user_preferences")
    .select("data")
    .eq("owner_id", owner)
    .is("deleted_at", null)
    .abortSignal(AbortSignal.timeout(8000))
    .maybeSingle();
  const prefs = previous.data?.data;
  if (prefs?.onboarded === true) {
    return {
      onboarded: true,
      display_name:
        typeof prefs.displayName === "string"
          ? prefs.displayName.slice(0, 80)
          : "",
      timezone: typeof prefs.timezone === "string" ? prefs.timezone : null,
      upgrade_reminders: data?.upgrade_reminders ?? false,
      recap_email: data?.recap_email ?? false,
    };
  }
  return data;
}

export async function readDailyReflectionConsent(owner: string) {
  const client = await clientFor(owner);
  if (!client) return null;
  const {data,error} = await client.from("journal_cloud_profile").select("daily_reflection")
    .eq("owner_id",owner).abortSignal(AbortSignal.timeout(8000)).maybeSingle();
  if (error) throw error;
  return typeof data?.daily_reflection === "boolean" ? data.daily_reflection : null;
}

export async function saveJournalProfile(
  owner: string,
  profile: {
    display_name?: string;
    onboarded?: boolean;
    timezone?: string;
    daily_reflection?: boolean;
    recap_email?: boolean;
    upgrade_reminders?: boolean;
  },
) {
  const client = await clientFor(owner);
  if (!client) return false;
  const { error } = await client
    .from("journal_cloud_profile")
    .upsert({ owner_id: owner, ...profile }, { defaultToNull: false })
    .abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;
  return true;
}
