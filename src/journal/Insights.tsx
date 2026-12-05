import { router, useLocalSearchParams } from "expo-router";
import { hasPro } from "../core/engine";
import { showPricing } from "./Pricing";
import { FeedbackToast } from "./FeedbackToast";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { useJournal } from "./store";
import { useJournalToday } from "./dates";
import { dayRevision, recapsEnabled } from "./daily";
import { generateDailySummary } from "./summaries";
import type { Entry, DaySummary } from "./model";
import { MoodOverview } from "./MoodOverview";
import { JournalTimeline } from "./Timeline";
import { saveJournalProfile } from "./cloud";
import { RevisitCard } from "./RevisitCard";
import { CalendarSwipe } from "./CalendarSwipe";
import { EntryDetail } from "./EntryDetail";
import { HabitsPanel, JournalLens } from "./HabitsPanel";
import { WeeklyReflection } from "./WeeklyReflection";
import type { HabitRecord } from "./habits";
import {
  JAction,
  JListText,
  JournalModal,
  JournalScreen,
  useJournalColors,
  journalStyles as s,
} from "./ui";

const noEntries: Entry[] = [];
const noSummaries: DaySummary[] = [];
const noHabitRecords: HabitRecord[] = [];

export function JournalInsights() {
  const c = useJournalColors();
  const owner = useDaywriteStore((state) => state.data.ownerId);
  const pro = useDaywriteStore((state) => hasPro(state.entitlement));
  const preferences = useDaywriteStore((state) => state.data.preferences);
  const today = useJournalToday(preferences.timezone);
  const journal = useJournal();
  const entries = journal.owner === owner ? journal.entries : noEntries;
  const summaries = journal.owner === owner ? journal.summaries : noSummaries;
  const records =
    journal.owner === owner ? journal.habitRecords : noHabitRecords;
  const [date, setDate] = useState<string | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [period, setPeriod] = useState<"Weekly" | "Daily">("Weekly");
  const [dailyDate, setDailyDate] = useState("");
  const { lens: requestedLens } = useLocalSearchParams<{ lens?: string }>();
  const [localLens, setLens] = useState<"moods" | "habits">("moods");
  const lens =
    requestedLens === "habits" || requestedLens === "moods"
      ? requestedLens
      : localLens;
  const [proposedSchedule, setProposedSchedule] = useState<{
    habitId: string;
    weekdays: number[];
  }>();
  const [error, setError] = useState("");
  // Hash each day's pages only when journal data changes, never when opening a modal.
  const days = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    for (const item of entries) {
      if (item.date > today) continue;
      const daily = groups.get(item.date) || [];
      daily.push(item);
      groups.set(item.date, daily);
    }
    const byDate = new Map(summaries.map((summary) => [summary.date, summary]));
    return [...groups.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([day, daily]) => {
        const candidate = byDate.get(day);
        const revision = candidate ? dayRevision(daily) : null;
        return {
          day,
          daily,
          summary: candidate?.revision === revision ? candidate : undefined,
        };
      });
  }, [entries, summaries, today]);
  const selectedEntries = useMemo(
    () =>
      [...(days.find((item) => item.day === date)?.daily || [])].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      ),
    [days, date],
  );
  const selectedSummary = days.find((item) => item.day === date)?.summary;
  const completedDays = days.filter((item) => item.day < today);
  const dailyIndex = Math.max(
    0,
    completedDays.findIndex((item) => item.day === dailyDate),
  );
  const current = completedDays[dailyIndex];
  const navigateDay = (direction: number) => {
    const target = completedDays[dailyIndex - direction];
    if (target) setDailyDate(target.day);
  };
  return (
    <JournalScreen title="A little perspective.">
      <JournalLens
        value={lens}
        onChange={(next) => {
          if (requestedLens) router.setParams({ lens: undefined });
          setLens(next);
        }}
      />
      {lens === "habits" ? (
        <HabitsPanel
          mode="insights"
          owner={owner}
          today={today}
          onEntry={setEntry}
          proposedSchedule={proposedSchedule}
          onEditClose={() => setProposedSchedule(undefined)}
        />
      ) : (
        <MoodOverview entries={entries} today={today} onDay={setDate} />
      )}
      <JListText style={s.heading}>Reflections</JListText>
      <View accessibilityRole="tablist" style={s.pair}>
        {(["Weekly", "Daily"] as const).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            aria-selected={period === item}
            accessibilityState={{ selected: period === item }}
            onPress={() => setPeriod(item)}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 16,
              backgroundColor: period === item ? c.soft : c.surface,
            }}
          >
            <JListText>
              {item}
              {item === "Daily" && !pro ? " · Pro" : ""}
            </JListText>
          </Pressable>
        ))}
      </View>
      {period === "Weekly" && journal.owner === owner && (
        <WeeklyReflection
          key={owner}
          owner={owner}
          today={today}
          entries={entries}
          records={records}
          onEdit={(adjustment) => {
            setProposedSchedule(adjustment);
            setLens("habits");
          }}
        />
      )}
      {period === "Daily" &&
        (!pro ? (
          <View
            style={{
              backgroundColor: c.soft,
              borderRadius: 20,
              padding: 18,
              gap: 10,
            }}
          >
            <JListText style={s.heading}>Your day, reflected back</JListText>
            <JListText>
              With Pro, wake up to a reflection on yesterday’s moments and one
              thought to carry forward.
            </JListText>
            <JAction label="Explore DayWrite Pro" onPress={showPricing} />
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <CalendarSwipe onPage={navigateDay}>
              <View
                style={{
                  backgroundColor: c.soft,
                  padding: 18,
                  gap: 12,
                  borderRadius: 20,
                }}
              >
                <JListText style={s.heading}>
                  {current?.day || "Daily reflection"}
                </JListText>
                {current?.summary ? (
                  <>
                    <JListText>{current.summary.summary}</JListText>
                    <JListText>{current.summary.suggestion}</JListText>
                  </>
                ) : current ? (
                  <JAction
                    label={
                      journal.summarizing
                        ? "Reflecting…"
                        : "Reflect on this day"
                    }
                    disabled={!!journal.summarizing}
                    onPress={() =>
                      void generateDailySummary(owner, current.day)
                    }
                  />
                ) : (
                  <JListText>
                    Your first reflection can appear after a day with a journal
                    moment ends.
                  </JListText>
                )}
                {completedDays.length > 1 && (
                  <View style={s.pair}>
                    <JAction
                      secondary
                      label="Earlier day"
                      disabled={dailyIndex + 1 >= completedDays.length}
                      onPress={() => navigateDay(-1)}
                    />
                    <JAction
                      secondary
                      label="Later day"
                      disabled={dailyIndex === 0}
                      onPress={() => navigateDay(1)}
                    />
                  </View>
                )}
              </View>
            </CalendarSwipe>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
            >
              <JListText style={{ flex: 1 }}>
                Automatic end-of-day reflections
              </JListText>
              <Switch
                accessibilityLabel="Automatic end-of-day reflections"
                value={recapsEnabled(preferences.journalSummaryConsent)}
                onValueChange={(journalSummaryConsent) =>
                  void saveJournalProfile(owner, {
                    daily_reflection: journalSummaryConsent,
                    timezone: preferences.timezone,
                  })
                    .then((ok) => {
                      const app = useDaywriteStore.getState();
                      if (!ok || app.data.ownerId !== owner)
                        throw new Error("Account unavailable");
                      return app.updatePreferences({ journalSummaryConsent });
                    })
                    .catch(() =>
                      setError("Could not save your reflection preference."),
                    )
                }
              />
            </View>
            <JListText style={{ color: c.muted, fontSize: 12 }}>
              After midnight in {preferences.timezone}, AI can reflect on the
              day’s synced moments, including private saves, while the app is
              closed.
            </JListText>
          </View>
        ))}
      {lens === "moods" &&
        entries
          .filter((e) => e.revisit)
          .slice(0, 1)
          .map((e) => (
            <RevisitCard
              key={e.id}
              owner={owner}
              revisit={e.revisit!}
              onOpen={(id) =>
                setEntry(entries.find((item) => item.id === id) ?? null)
              }
              onHide={() =>
                void useJournal
                  .getState()
                  .hideRevisit(owner, e.id)
                  .catch(() => setError("Could not hide this suggestion."))
              }
            />
          ))}
      <FeedbackToast message={error || journal.summaryError} />
      {!!date && !entry && (
        <JournalModal title={date || "Your day"} onClose={() => setDate(null)}>
          <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
            <JListText style={s.heading}>{date}</JListText>
            {pro && selectedSummary ? (
              <>
                <JListText>{selectedSummary.summary}</JListText>
                <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                  A gentle thought for tomorrow
                </JListText>
                <JListText>{selectedSummary.suggestion}</JListText>
                <JListText style={{ color: c.muted, fontSize: 12 }}>
                  AI reflection · {selectedSummary.timezone} · a perspective,
                  not an assessment.
                </JListText>
              </>
            ) : date < today ? (
              <>
                <JListText>
                  This sends all {selectedEntries.length} moments from this
                  date, including chosen moods, to your AI provider for a daily
                  recap and one hopeful suggestion.
                </JListText>
                <JAction
                  label={
                    journal.summarizing === date
                      ? "Reflecting…"
                      : pro
                        ? "Reflect on this day with AI"
                        : "Explore Pro for daily recaps"
                  }
                  disabled={!!journal.summarizing}
                  onPress={() => {
                    if (!pro) {
                      setDate(null);
                      showPricing();
                      return;
                    }
                    void generateDailySummary(owner, date);
                  }}
                />
              </>
            ) : (
              <JListText>
                This day is still unfolding. Its recap will be available after
                midnight in {preferences.timezone}.
              </JListText>
            )}
            <FeedbackToast message={journal.summaryError} />
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              Every moment from this day
            </JListText>
            <JournalTimeline
              entries={selectedEntries}
              timezone={preferences.timezone}
              onSelect={setEntry}
            />
          </ScrollView>
        </JournalModal>
      )}
      <EntryDetail entry={entry} onClose={() => setEntry(null)} />
    </JournalScreen>
  );
}
