import { useMemo, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { useJournal } from "./store";
import { useJournalToday } from "./dates";
import { AUTO_RECAP_DAYS, dayRevision, recapsEnabled } from "./daily";
import { generateDailySummary } from "./summaries";
import type { Entry, DaySummary } from "./model";
import { MoodOverview } from "./MoodOverview";
import { RevisitCard } from "./RevisitCard";
import { EntryDetail } from "./EntryDetail";
import { StaticAppIcon as AppIcon } from "./StaticAppIcon";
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

export function JournalInsights() {
  const c = useJournalColors();
  const owner = useDaywriteStore((state) => state.data.ownerId);
  const preferences = useDaywriteStore((state) => state.data.preferences);
  const today = useJournalToday(preferences.timezone);
  const journal = useJournal();
  const entries = journal.owner === owner ? journal.entries : noEntries;
  const summaries = journal.owner === owner ? journal.summaries : noSummaries;
  const [date, setDate] = useState<string | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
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
      <MoodOverview entries={entries} today={today} onDay={setDate} />
      <JListText style={{ color: c.muted }}>
        Your pages stay yours. Revisit a whole day, then open any page for its
        full details.
      </JListText>
      <View
        style={{
          backgroundColor: c.soft,
          borderRadius: 22,
          padding: 18,
          gap: 12,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <JListText style={{ flex: 1, fontFamily: "Nunito_700Bold" }}>
            Automatic daily AI reflections
          </JListText>
          <Switch
            accessibilityLabel="Automatic daily AI reflections"
            value={recapsEnabled(preferences.journalSummaryConsent)}
            onValueChange={(value) => {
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
          When a day ends at midnight in {preferences.timezone}, Daywrite sends
          that day&apos;s pages and moods (including privately saved pages) to
          your AI provider for a recap and one hopeful thought for tomorrow. If
          the app is closed then, recaps for the last {AUTO_RECAP_DAYS} days are
          created the next time you open it. Requires sign-in; no audio is sent.
          Turn this off to keep pages on this device only.
        </JListText>
      </View>
      {!!journal.summarizing && (
        <JListText accessibilityLiveRegion="polite">
          Reflecting on {journal.summarizing}…
        </JListText>
      )}
      {!!(error || journal.error || journal.summaryError) && (
        <JListText accessibilityRole="alert">
          {error || journal.error || journal.summaryError}
        </JListText>
      )}
      {entries
        .filter((e) => e.revisit)
        .slice(0, 5)
        .map((e) => (
          <RevisitCard key={e.id} owner={owner} revisit={e.revisit!} />
        ))}
      {!days.length && (
        <JListText>
          Save your first page to begin. A daily recap becomes available after
          that day ends.
        </JListText>
      )}
      {days.map(({ day, daily, summary }) => {
        return (
          <Pressable
            android_ripple={{ color: "#858BB025" }}
            key={day}
            accessibilityRole="button"
            accessibilityLabel={`Open insights for ${day}`}
            onPress={() => setDate(day)}
            style={{
              backgroundColor: c.surface,
              padding: 20,
              borderRadius: 22,
              gap: 10,
            }}
          >
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              {day === today ? "Today · still unfolding" : day} · {daily.length}{" "}
              {daily.length === 1 ? "page" : "pages"}
            </JListText>
            <JListText numberOfLines={3} style={{ color: c.muted }}>
              {summary?.summary ||
                (day === today
                  ? "Keep writing. Your day-end reflection will wait until the day is complete."
                  : "Open to revisit your pages or create an AI recap.")}
            </JListText>
          </Pressable>
        );
      })}
      {!!date && !entry && (
        <JournalModal onClose={() => setDate(null)}>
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
                  This sends all {selectedEntries.length} pages from this date,
                  including chosen moods, to your AI provider for a daily recap
                  and one hopeful suggestion.
                </JListText>
                <JAction
                  label={
                    journal.summarizing === date
                      ? "Reflecting…"
                      : "Reflect on this day with AI"
                  }
                  disabled={!!journal.summarizing}
                  onPress={() => {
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
            {!!journal.summaryError && (
              <JListText accessibilityRole="alert">
                {journal.summaryError}
              </JListText>
            )}
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              Every page from this day
            </JListText>
            {selectedEntries.map((item) => (
              <Pressable
                android_ripple={{ color: "#858BB025" }}
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Read ${item.title}`}
                onPress={() => setEntry(item)}
                style={{
                  paddingVertical: 15,
                  borderBottomWidth: 1,
                  borderBottomColor: c.line,
                }}
              >
                <>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <JListText style={{ flex: 1 }}>{item.title}</JListText>
                    <AppIcon name="open" size={17} color={c.muted} />
                  </View>
                  <JListText style={{ fontSize: 12, color: c.muted }}>
                    {item.mood || "No mood chosen"} ·{" "}
                    {new Intl.DateTimeFormat(undefined, {
                      timeZone: item.timezone || preferences.timezone,
                      hour: "2-digit",
                      minute: "2-digit",
                    }).format(new Date(item.createdAt))}
                  </JListText>
                </>
              </Pressable>
            ))}
            <JAction
              label="Close day"
              secondary
              onPress={() => setDate(null)}
            />
          </ScrollView>
        </JournalModal>
      )}
      <EntryDetail entry={entry} onClose={() => setEntry(null)} />
    </JournalScreen>
  );
}
