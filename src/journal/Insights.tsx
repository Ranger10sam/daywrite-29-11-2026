import { hasPro } from "../core/engine";
import { showPricing } from "./Pricing";
import { FeedbackToast } from "./FeedbackToast";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { useJournal } from "./store";
import { useJournalToday } from "./dates";
import { AUTO_RECAP_DAYS, dayRevision, recapsEnabled } from "./daily";
import { generateDailySummary } from "./summaries";
import type { Entry, DaySummary } from "./model";
import { MoodOverview } from "./MoodOverview";
import { JournalTimeline } from "./Timeline";
import { RevisitCard } from "./RevisitCard";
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
  const [expanded, setExpanded] = useState(false);
  const [lens, setLens] = useState<"moods" | "habits">("moods");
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
  return (
    <JournalScreen title="A little perspective.">
      <JournalLens value={lens} onChange={setLens} />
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
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          padding: 16,
          borderRadius: 18,
          backgroundColor: c.soft,
        }}
      >
        <JListText>Daily & weekly reflections</JListText>
        <JListText>{expanded ? "−" : "＋"}</JListText>
      </Pressable>
      <View style={{ display: expanded ? "flex" : "none", gap: 14 }}>
        {journal.owner === owner && (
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
        {lens === "moods" && (
          <>
            <JListText style={{ color: c.muted }}>
              Your moments stay yours. Revisit a whole day, then open any moment
              for its full details.
            </JListText>
            <View
              style={{
                backgroundColor: c.soft,
                borderRadius: 22,
                padding: 18,
                gap: 12,
              }}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <JListText style={{ flex: 1, fontFamily: "Nunito_700Bold" }}>
                  Automatic daily AI reflections · Pro
                </JListText>
                <Switch
                  accessibilityLabel="Automatic daily AI reflections"
                  value={pro && recapsEnabled(preferences.journalSummaryConsent)}
                  onValueChange={(value) => {
                    if (!pro) return showPricing();
                    void useDaywriteStore
                      .getState()
                      .updatePreferences({ journalSummaryConsent: value })
                      .then(() => useJournal.setState({ summaryError: "" }))
                      .catch(() =>
                        setError("This sharing preference could not be saved."),
                      );
                  }}
                />
              </View>
              <JListText style={{ fontSize: 12, color: c.muted }}>
                When enabled, after midnight in {preferences.timezone}, Daywrite
                sends that day&apos;s moments and moods (including privately
                saved moments) to your AI provider for a recap and one hopeful
                thought for tomorrow. If the app is closed then, recaps for the
                last {AUTO_RECAP_DAYS} days are created the next time you open
                it. Requires sign-in; no audio is sent. Turn this off to stop
                automatic recaps in the app. Cloud backup and email delivery are
                managed in Settings.
              </JListText>
            </View>
            {!!journal.summarizing && (
              <JListText accessibilityLiveRegion="polite">
                Reflecting on {journal.summarizing}…
              </JListText>
            )}
            <FeedbackToast
              message={error || journal.error || journal.summaryError}
            />
            {entries
              .filter((e) => e.revisit)
              .slice(0, 1)
              .map((e) => (
                <RevisitCard
                  key={e.id}
                  owner={owner}
                  revisit={e.revisit!}
                  onOpen={(id) =>
                    setEntry(entries.find((page) => page.id === id) ?? null)
                  }
                  onHide={() =>
                    void useJournal
                      .getState()
                      .hideRevisit(owner, e.id)
                      .catch(() =>
                        setError("Could not hide this suggestion. Try again."),
                      )
                  }
                />
              ))}
            {!days.length && (
              <JListText>
                Save your first moment to begin. A daily recap becomes available
                with Pro after that day ends.
              </JListText>
            )}
            {days.map(({ day, daily, summary }) => {
              return (
                <Pressable
                  android_ripple={{ color: "#858BB025" }}
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={`Open insights for ${day}`}
                  disabled={day === today}
                  onPress={() => setDate(day)}
                  style={{
                    backgroundColor: c.surface,
                    padding: 20,
                    borderRadius: 22,
                    gap: 10,
                  }}
                >
                  <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                    {day === today ? "Today · still unfolding" : day} ·{" "}
                    {daily.length} {daily.length === 1 ? "moment" : "moments"}
                  </JListText>
                  <JListText numberOfLines={3} style={{ color: c.muted }}>
                    {summary?.summary ||
                      (day === today
                        ? "Keep writing. Your day-end reflection will wait until the day is complete."
                        : "Open to revisit your moments or create an AI recap.")}
                  </JListText>
                </Pressable>
              );
            })}
          </>
        )}
      </View>
      {!!date && !entry && (
        <JournalModal title={date || "Your day"} onClose={() => setDate(null)}>
          <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
            <JListText style={s.heading}>{date}</JListText>
            {selectedSummary ? (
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
                      : pro ? "Reflect on this day with AI" : "Explore Pro for daily recaps"
                  }
                  disabled={!!journal.summarizing}
                  onPress={() => {
                    if (!pro) { setDate(null); showPricing(); return; }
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
