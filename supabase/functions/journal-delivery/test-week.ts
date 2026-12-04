import { deliveryTestWeek } from "../../../src/journal/deliveryTestWeek.ts";
import { EntrySchema, privateReflection } from "../../../src/journal/model.ts";
import { HabitRecordSchema } from "../../../src/journal/habits.ts";
import { shiftDay } from "../../../src/journal/metrics.ts";
import { weeklyReview } from "../../../src/journal/weeklyReview.ts";
import { emailIdempotencyKey } from "../_shared/brevo.ts";
import { adminClient } from "../_shared/http.ts";

export async function seedWeek(
  owner: string,
  localDate: string,
  timezone: string,
) {
  const { days, habits } = deliveryTestWeek(localDate);
  const start = days[0]!.date;
  const key = owner + ":sample-week:" + start;
  const definitions = await Promise.all(
    habits.map(async (h, i) =>
      HabitRecordSchema.parse({
        id: await emailIdempotencyKey(key, 7 + i),
        kind: "definition",
        ownerId: owner,
        date: start,
        pauses: [],
        schedules: [],
        archivedOn: shiftDay(start, 7),
        space: {
          title: h.title,
          cue: "",
          kind: "habit",
          time: "19:00",
          notify: false,
          active: true,
          date: start,
          icon: i === 0 ? "walk" : "book",
          weekdays: h.planned.map((d) =>
            new Date(d + "T12:00:00Z").getUTCDay()
          ),
        },
      })
    ),
  );
  const pages = await Promise.all(days.map(async (day, i) =>
    EntrySchema.parse({
      ...privateReflection(day.notes[0]!, day.moods[0]!),
      id: await emailIdempotencyKey(key, i),
      ownerId: owner,
      date: day.date,
      timezone,
      createdAt: day.date + "T09:00:00.000Z",
      text: day.notes[0],
      source: "manual",
      tags: ["sample week"],
      completedSpaceIds: definitions.filter((_, j) =>
        habits[j]!.done.includes(day.date)
      ).map((h) => h.id),
    })
  ));
  const result = await adminClient().rpc("seed_journal_week", {
    p_owner: owner,
    p_pages: pages,
    p_habits: definitions,
  });
  if (result.error) throw result.error;
}

export async function loadTestWeek(owner: string, localDate: string) {
  const dates = deliveryTestWeek(localDate).days;
  const start = dates[0]!.date, end = dates[6]!.date;
  const db = adminClient();
  async function records(table: string, from?: string) {
    const rows: unknown[] = [];
    for (let offset = 0;; offset += 100) {
      let q = db.from(table).select("page").eq("owner_id", owner).lte(
        "journal_date",
        end,
      ).not("page", "is", null);
      if (from) q = q.gte("journal_date", from);
      const result = await q.order("id").range(offset, offset + 99);
      if (result.error) throw result.error;
      rows.push(...result.data.map((row) => row.page));
      if (result.data.length < 100) return rows;
    }
  }
  const [pages, habits] = await Promise.all([
    records("journal_cloud_pages", start),
    records("journal_habit_records"),
  ]);
  const entries = EntrySchema.array().parse(pages);
  const { signals } = weeklyReview(
    entries,
    HabitRecordSchema.array().parse(habits),
    owner,
    start,
    end,
  );
  return {
    start,
    end,
    signals,
    lastEntries: entries.filter((e) => e.date === end),
  };
}
