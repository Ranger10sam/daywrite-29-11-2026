import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Switch, View } from "react-native";
import { z } from "zod";
import { invokeAuthenticated } from "../services/api";
import { getAccountGeneration } from "../services/auth/context";
import { draftStorage } from "../services/drafts";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { CalendarSwipe } from "./CalendarSwipe";
import { FeedbackToast } from "./FeedbackToast";
import { dayRevision } from "./daily";
import {
  habitDefinitions,
  habitWeek,
  scheduledOn,
  weekStart,
  type HabitRecord,
} from "./habits";
import { shiftDay } from "./metrics";
import { WeeklyReflectionSchema, type Entry } from "./model";
import { canAutoSummarize } from "./summaries";
import { JAction, JListText, journalStyles as s, useJournalColors } from "./ui";

const savedSchema = z.object({
  reflection: WeeklyReflectionSchema,
  revision: z.string(),
  pro: z.boolean().optional(),
});
const cacheSchema = z.record(z.iso.date(), savedSchema);
type Weekly = z.infer<typeof WeeklyReflectionSchema>;
const rangeLabel = (date: string) =>
  new Date(date + "T12:00:00Z").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

export function WeeklyReflection({
  owner,
  today,
  entries,
  records,
  onEdit,
}: {
  owner: string;
  today: string;
  entries: Entry[];
  records: HabitRecord[];
  onEdit: (adjustment: NonNullable<Weekly["adjustment"]>) => void;
}) {
  const c = useJournalColors();
  const { timezone, journalWeeklyConsent } = useDaywriteStore(
    (state) => state.data.preferences,
  );
  const [offset, setOffset] = useState(0);
  const [saved, setSaved] = useState<{ key: string; reflection: Weekly }>();
  const [loaded, setLoaded] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempted = useRef<string>(undefined);
  const latestEnd = shiftDay(weekStart(today), -1);
  const weeks = useMemo(() => {
    const ends = new Set<string>();
    const include = (date: string) => {
      const weekEnd = shiftDay(weekStart(date), 6);
      if (weekEnd <= latestEnd) ends.add(weekEnd);
    };
    for (const entry of entries)
      if (entry.ownerId === owner) include(entry.date);
    for (const habit of habitDefinitions(entries, records, owner)) {
      if (habit.space.kind !== "habit") continue;
      const last =
        habit.archivedOn && habit.archivedOn < latestEnd
          ? habit.archivedOn
          : latestEnd;
      for (
        let start = weekStart(habit.date);
        start <= last;
        start = shiftDay(start, 7)
      ) {
        const end = shiftDay(start, 6);
        if (ends.has(end)) continue;
        for (let i = 0; i < 7; i++) {
          if (scheduledOn(habit, shiftDay(start, i))) {
            ends.add(end);
            break;
          }
        }
      }
    }
    return ends.size ? [...ends].sort().reverse() : [latestEnd];
  }, [entries, records, owner, latestEnd]);
  const maxOffset = weeks.length - 1;
  const page = Math.min(offset, maxOffset);
  const end = weeks[page]!;
  const start = shiftDay(end, -6);
  const { facts, signals, revision, editableIds } = useMemo(() => {
    const weekEntries = entries.filter(
      (entry) =>
        entry.ownerId === owner && entry.date >= start && entry.date <= end,
    );
    const groups = new Map<string, Entry[]>();
    for (const entry of weekEntries)
      groups.set(entry.date, [...(groups.get(entry.date) ?? []), entry]);
    const definitions = habitDefinitions(entries, records, owner).filter(
      (habit) => habit.space.kind === "habit",
    );
    const logged = definitions
      .map((habit) => {
        const days = habitWeek(habit, entries, records, start, end);
        return {
          id: habit.id,
          title: habit.space.title,
          planned: days.filter((day) => day.planned).map((day) => day.date),
          done: days.filter((day) => day.done).map((day) => day.date),
        };
      })
      .filter((habit) => habit.planned.length)
      .sort(
        (a, b) => b.done.length - a.done.length || a.id.localeCompare(b.id),
      );
    const signals = {
      days: [...groups.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, pages]) => ({
          date,
          pages: pages.length,
          moods: [
            ...new Set(
              pages.flatMap((entry) => (entry.mood ? [entry.mood] : [])),
            ),
          ].sort(),
          notes: [...pages]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 3)
            .map((entry) => (entry.summary || entry.text).slice(0, 240)),
        })),
      habits: logged.slice(0, 30),
    };
    return {
      facts: {
        dates: groups.size,
        completed: logged.reduce((n, habit) => n + habit.done.length, 0),
      },
      signals,
      revision: dayRevision(weekEntries) + JSON.stringify(signals.habits),
      editableIds: new Set(
        definitions
          .filter((habit) => !habit.archivedOn)
          .map((habit) => habit.id),
      ),
    };
  }, [entries, records, owner, start, end]);
  const key = "journal-weekly-v1:" + owner;
  const identity = key + ":" + end + ":" + timezone + ":" + revision;
  const current = useRef(identity);
  useEffect(() => {
    current.current = identity;
    let alive = true;
    void draftStorage
      .getItem(key)
      .then((raw) => {
        if (!alive || !raw) return;
        const result = savedSchema.safeParse(JSON.parse(raw)[end]);
        if (
          result.success &&
          result.data.revision === timezone + ":" + revision
        )
          setSaved({ key: identity, reflection: result.data.reflection });
        else setSaved(undefined);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoaded(identity);
      });
    return () => {
      alive = false;
    };
  }, [identity, key, end, revision, timezone]);
  const generate = useCallback(
    async (automatic: boolean) => {
      if (process.env.EXPO_PUBLIC_AI_MODE !== "remote") {
        if (!automatic)
          setError("Weekly AI reflections need remote AI mode and sign-in.");
        return;
      }
      const generation = getAccountGeneration();
      const isCurrent = () =>
        current.current === identity &&
        useDaywriteStore.getState().data.ownerId === owner &&
        getAccountGeneration() === generation;
      const canContinue = () =>
        isCurrent() &&
        (!automatic ||
          useDaywriteStore.getState().data.preferences.journalWeeklyConsent ===
            true);
      if (!canContinue()) return;
      setError("");
      setBusy(true);
      try {
        const reflection = await invokeAuthenticated(
          "summarize-journal",
          { mode: "week", date: end, timezone, signals },
          WeeklyReflectionSchema,
          owner,
        );
        if (!canContinue()) return;
        const cache = cacheSchema.safeParse(
          JSON.parse((await draftStorage.getItem(key)) ?? "{}"),
        );
        if (!canContinue()) return;
        const recent = Object.entries({
          ...cache.data,
          [end]: { reflection, revision: timezone + ":" + revision },
        })
          .sort(([a], [b]) => b.localeCompare(a))
          .slice(0, 12);
        await draftStorage.setItem(
          key,
          JSON.stringify(Object.fromEntries(recent)),
        );
        if (isCurrent()) setSaved({ key: identity, reflection });
      } catch (failure) {
        if (isCurrent() && !automatic)
          setError(
            failure instanceof Error
              ? failure.message
              : "The weekly reflection could not be generated.",
          );
      } finally {
        setBusy(false);
      }
    },
    [identity, owner, end, timezone, signals, key, revision],
  );

  const reflection = saved?.key === identity ? saved.reflection : undefined;
  const hasData = !!signals.days.length || !!signals.habits.length;
  useEffect(() => {
    if (
      journalWeeklyConsent !== true ||
      end !== latestEnd ||
      loaded !== identity ||
      reflection ||
      busy ||
      !hasData ||
      attempted.current === identity
    )
      return;
    let active = true;
    void canAutoSummarize(owner).then((available) => {
      if (!active || !available) return;
      attempted.current = identity;
      void generate(true);
    });
    return () => {
      active = false;
    };
  }, [
    journalWeeklyConsent,
    end,
    latestEnd,
    loaded,
    identity,
    reflection,
    busy,
    hasData,
    owner,
    generate,
  ]);

  const adjustment = reflection?.adjustment;
  return (
    <CalendarSwipe
      onPage={(direction) => {
        if (!busy)
          setOffset(Math.max(0, Math.min(maxOffset, page - direction)));
      }}
    >
      <View
        style={{
          padding: 18,
          borderRadius: 22,
          backgroundColor: c.soft,
          gap: 12,
        }}
      >
        <JListText style={s.heading}>Weekly reflection</JListText>
        <JListText style={{ color: c.muted }}>
          {rangeLabel(start)}–{rangeLabel(end)}
        </JListText>
        <View style={s.pair}>
          <View style={s.half}>
            <JAction
              secondary
              label="Earlier week"
              disabled={busy || page >= maxOffset}
              onPress={() => setOffset(page + 1)}
            />
          </View>
          <View style={s.half}>
            <JAction
              secondary
              label="Later week"
              disabled={busy || !page}
              onPress={() => setOffset(page - 1)}
            />
          </View>
        </View>
        {hasData ? (
          <>
            <JListText>
              {facts.dates} {facts.dates === 1 ? "day" : "days"} journaled ·{" "}
              {facts.completed} habit{" "}
              {facts.completed === 1 ? "check-in" : "check-ins"}
            </JListText>
            {reflection ? (
              <>
                <JListText>{reflection.summary}</JListText>
                <JListText style={{ color: c.muted }}>
                  {reflection.suggestion}
                </JListText>
                {adjustment && editableIds.has(adjustment.habitId) && (
                  <>
                    <JListText>{adjustment.reason}</JListText>
                    <JAction
                      secondary
                      label="Review habit change"
                      onPress={() => onEdit(adjustment)}
                    />
                  </>
                )}
              </>
            ) : (
              <JAction
                label={busy ? "Reflecting…" : "Reflect on this week with AI"}
                disabled={busy || loaded !== identity}
                onPress={() => void generate(false)}
              />
            )}
          </>
        ) : (
          <JListText style={{ color: c.muted }}>
            Journal moments and habit activity will give this week something to
            reflect on.
          </JListText>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <JListText style={{ flex: 1 }}>
            Automatic weekly AI reflections
          </JListText>
          <Switch
            accessibilityLabel="Automatic weekly AI reflections"
            value={journalWeeklyConsent === true}
            onValueChange={(value) =>
              void useDaywriteStore
                .getState()
                .updatePreferences({ journalWeeklyConsent: value })
                .catch(() =>
                  setError("Could not save your reflection preference."),
                )
            }
          />
        </View>
        <JListText style={{ fontSize: 12, color: c.muted }}>
          AI uses short excerpts from that week’s moments, including private
          saves, plus moods and habit activity. When enabled, the latest
          completed week is reflected on when you open Insights.
        </JListText>
        <FeedbackToast message={error} />
      </View>
    </CalendarSwipe>
  );
}
