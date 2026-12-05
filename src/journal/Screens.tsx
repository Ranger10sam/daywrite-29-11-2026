import { LinearGradient } from "expo-linear-gradient";
import { ProBanner, showPricing } from "./Pricing";
import { IntegrationSettings } from "./IntegrationSettings";
import { CalendarSwipe } from "./CalendarSwipe";
import { shiftDay } from "./metrics";
import { FeedbackToast } from "./FeedbackToast";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Pressable,
  TextInput,
  Switch,
  ScrollView,
  AppState,
  LayoutAnimation,
} from "react-native";
import { journalTemplates, homeHeadlines } from "./templates";
import { JournalTimeline } from "./Timeline";
import { DateStrip } from "./DateStrip";
import { router, useLocalSearchParams } from "expo-router";
import { useShallow } from "zustand/react/shallow";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { authService } from "../services/auth";
import { confirmAction } from "../components/ui";
import {
  JournalScreen,
  JListText,
  JAction,
  MoodPicker,
  MoodFace,
  useJournalColors,
  journalStyles as s,
  JournalTransition,
  useJournalMotion,
} from "./ui";
import { useJournal } from "./store";
import { SignInBanner } from "./SignInBanner";
import { HabitsPanel, JournalLens } from "./HabitsPanel";
import { habitCompletion, habitDefinitions } from "./habits";
import { JournalEditor } from "./Editor";
import { monthDates, shiftMonth, type Entry } from "./model";
import { useJournalToday } from "./dates";
import { journalDateAllowed } from "./model";
import { hasPro } from "../core/engine";
import { EntryDetail } from "./EntryDetail";
import { StaticAppIcon as AppIcon } from "./StaticAppIcon";
import type { AppIconName } from "./iconTypes";

const settingsSections: { label: string; icon: AppIconName }[] = [
  { label: "Account", icon: "account" },
  { label: "Appearance", icon: "appearance" },
  { label: "Privacy", icon: "privacy" },
  { label: "Cloud & subscriptions", icon: "account" },
  { label: "AI Usage", icon: "insights" },
  { label: "About DayWrite", icon: "about" },
];
function useEntries() {
  const owner = useDaywriteStore((s) => s.data.ownerId);
  const timezone = useDaywriteStore((s) => s.data.preferences.timezone);
  const state = useJournal(
    useShallow((s) => ({ owner: s.owner, entries: s.entries, error: s.error })),
  );
  useEffect(() => {
    void useJournal.getState().load(owner);
  }, [owner]);
  return {
    ...state,
    owner,
    today: useJournalToday(timezone),
    entries: state.owner === owner ? state.entries : [],
  };
}
type EditorTarget = {
  habitId?: string;
  owner: string;
  date: string;
  mood: Entry["mood"];
  starter?: string;
  prompt?: string;
};
export function JournalHome() {
  const [open, setOpen] = useState<Entry | null>(null);
  const openPage = useCallback((entry: Entry) => setOpen(entry), []);
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const openEditor = useCallback(
    (target: EditorTarget) => setTarget(target),
    [],
  );
  const closeEditor = useCallback(() => setTarget(null), []);
  return (
    <>
      <JournalHomeContent onWrite={openEditor} onEntry={openPage} />
      <EntryDetail entry={open} onClose={() => setOpen(null)} />
      {target && (
        <JournalEditor key={target.owner} {...target} onClose={closeEditor} />
      )}
    </>
  );
}
const JournalHomeContent = memo(function JournalHomeContent({
  onWrite,
  onEntry,
}: {
  onWrite: (target: EditorTarget) => void;
  onEntry: (entry: Entry) => void;
}) {
  const [headline, setHeadline] = useState(
    () => homeHeadlines[Math.floor(Math.random() * homeHeadlines.length)]!,
  );
  useEffect(() => {
    let previous = AppState.currentState;
    const sub = AppState.addEventListener("change", (state) => {
      if (previous === "background" && state === "active")
        setHeadline(
          (old) =>
            homeHeadlines.filter((t) => t !== old)[
              Math.floor(Math.random() * (homeHeadlines.length - 1))
            ]!,
        );
      previous = state;
    });
    return () => sub.remove();
  }, []);
  const c = useJournalColors();
  const { entries, owner, today, error } = useEntries();
  const p = useDaywriteStore((s) => s.data.preferences);
  const [googleName, setGoogleName] = useState("");
  const [mood, setMood] = useState<Entry["mood"]>(null);
  const { lens: requestedLens } = useLocalSearchParams<{ lens?: string }>();
  const [localLens, setLocalLens] = useState<"moods" | "habits">("moods");
  const lens = requestedLens === "habits" ? "habits" : localLens;
  const setLens = (next: "moods" | "habits") => {
    setLocalLens(next);
    if (requestedLens) router.setParams({ lens: undefined });
  };
  useEffect(() => {
    let active = true;
    void authService
      .getSession()
      .then((session) => {
        if (active)
          setGoogleName(
            String(session?.user.user_metadata?.full_name || "").split(
              " ",
            )[0] || "",
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [owner]);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: p.timezone,
    }).format(new Date()),
  );
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const todayEntries = useMemo(
    () =>
      entries
        .filter((e) => e.date === today)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [entries, today],
  );
  return (
    <JournalScreen>
      <SignInBanner />
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <JListText numberOfLines={2} style={{ color: c.muted, flex: 1 }}>
            {greeting}, {p.displayName || googleName || "friend"}
          </JListText>
          <JListText
            style={{ color: c.muted, fontSize: 12, textAlign: "right" }}
          >
            {new Intl.DateTimeFormat(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            }).format(new Date(`${today}T12:00:00Z`))}
          </JListText>
        </View>
        <JListText
          accessibilityRole="header"
          style={{
            fontSize: 35,
            lineHeight: 43,
            fontFamily: "Nunito_800ExtraBold",
            letterSpacing: -1.3,
          }}
        >
          {headline}
        </JListText>
        <JListText style={{ color: c.muted, fontStyle: "italic" }}>
          “You don’t have to make sense of everything to make space for it.”
        </JListText>
      </View>
      <View
        style={{
          backgroundColor: c.lavender,
          borderRadius: 32,
          padding: 23,
          gap: 18,
          overflow: "hidden",
        }}
      >
        <LinearGradient
          pointerEvents="none"
          colors={[c.lavender, "#647F88"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
        />
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: 190,
            height: 190,
            borderRadius: 100,
            backgroundColor: "#F8CF84",
            opacity: 0.16,
            right: -60,
            top: -65,
          }}
        />
        <JListText style={[s.eyebrow, { color: "#FFFFFF" }]}>
          TODAY’S CHECK-IN
        </JListText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
          <MoodFace mood={mood || "calm"} size={96} />
          <View style={{ flex: 1 }}>
            <JListText
              style={{
                color: "#FFFFFF",
                fontSize: 25,
                lineHeight: 32,
                fontFamily: "Nunito_700Bold",
              }}
            >
              How does your{`\n`}heart feel?
            </JListText>
            <JListText style={{ color: "#F4F0FA", fontSize: 12, marginTop: 7 }}>
              No judgment. No perfect words.
            </JListText>
          </View>
        </View>
        <View style={{ backgroundColor: c.bg, borderRadius: 22, padding: 10 }}>
          <MoodPicker value={mood} onChange={setMood} />
        </View>
        <JAction
          label="Write a mood log"
          onPress={() => onWrite({ owner, date: today, mood })}
        />
      </View>
      <View style={{ gap: 12 }}>
        <JListText style={s.heading}>A moment for yourself</JListText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 12, paddingRight: 28 }}
        >
          {journalTemplates.map((template, i) => (
            <Pressable
              key={template.title}
              accessibilityRole="button"
              accessibilityLabel={
                i === 0
                  ? "Write about a moment"
                  : i === 1
                    ? "Write about a learning"
                    : template.title
              }
              onPress={() =>
                onWrite({
                  owner,
                  date: today,
                  mood,
                  starter: template.starter,
                  prompt: template.prompt,
                })
              }
              style={{
                width: 220,
                padding: 20,
                borderRadius: 24,
                backgroundColor: template.color,
                gap: 12,
              }}
            >
              <AppIcon
                name={i === 1 ? "learning" : "insights"}
                size={22}
                color="#4A4657"
              />
              <JListText
                style={{ fontFamily: "Nunito_700Bold", color: "#292B38" }}
              >
                {template.title}
              </JListText>
              <JListText style={{ fontSize: 12, color: "#575364" }}>
                {template.prompt}
              </JListText>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <JournalLens value={lens} onChange={setLens} />
      {lens === "moods" ? (
        <View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <JListText style={s.heading}>Today’s moments</JListText>
            <Pressable
              android_ripple={{ color: "#858BB025" }}
              accessibilityRole="button"
              accessibilityLabel="See all journal logs"
              onPress={() => router.navigate("/(tabs)/logs")}
              style={{
                padding: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <>
                <JListText style={{ color: c.lavender }}>See all</JListText>
                <AppIcon name="open" size={16} color={c.lavender} />
              </>
            </Pressable>
          </View>
          {todayEntries.length ? (
            <JournalTimeline
              entries={todayEntries.slice(0, 3)}
              timezone={p.timezone}
              onSelect={onEntry}
            />
          ) : (
            <JListText style={{ color: c.muted, marginTop: 12 }}>
              Your moments will appear here after you log one.
            </JListText>
          )}
        </View>
      ) : (
        <HabitsPanel
          owner={owner}
          today={today}
          onEntry={onEntry}
          onLog={(habit) =>
            onWrite({
              owner,
              date: today,
              mood,
              habitId: habit.id,
              starter: habit.space.title,
              prompt: "Write a little about how it went.",
            })
          }
        />
      )}
      <ProBanner />
      <FeedbackToast message={error} />
    </JournalScreen>
  );
});
export function JournalLogs() {
  const c = useJournalColors();
  const { entries, owner, today, error } = useEntries();
  const motion = useJournalMotion();
  const [showCalendar, setShowCalendar] = useState(false);
  const [lens, setLens] = useState<"moods" | "habits">("moods");
  const habitRecords = useJournal((state) => state.habitRecords);
  const [selectedDate, setDate] = useState(today);
  const date = selectedDate > today ? today : selectedDate;
  const month = date.slice(0, 7);
  const pageCalendar = (direction: number) => {
    const next = showCalendar
      ? shiftMonth(month, direction) + "-01"
      : shiftDay(date, direction * 7);
    if (next > today) {
      if (date < today) setDate(today);
      return;
    }
    setDate(next);
  };
  const monday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  const nextDisabled = showCalendar
    ? month === today.slice(0, 7)
    : shiftDay(date, 7 - monday) > today;
  const [open, setOpen] = useState<Entry | null>(null);
  const [writing, setWriting] = useState(false);
  const [failure, setFailure] = useState("");
  const entitlement = useDaywriteStore((state) => state.entitlement);
  const pro = hasPro(entitlement);
  const timezone = useDaywriteStore((s) => s.data.preferences.timezone);
  const canWrite = journalDateAllowed(date, today, pro);
  const datesWithEntries = useMemo(() => {
    if (lens === "moods") return new Set(entries.map((entry) => entry.date));
    const dates = new Set<string>();
    const definitions = new Map(
      habitDefinitions(entries, habitRecords, owner).map((habit) => [
        habit.id,
        habit,
      ]),
    );
    const mark = (id: string, date: string) => {
      const habit = definitions.get(id);
      if (
        habit &&
        habitCompletion(habit, entries, habitRecords, date).date === date
      )
        dates.add(date);
    };
    for (const entry of entries)
      for (const id of entry.completedSpaceIds ?? []) mark(id, entry.date);
    for (const record of habitRecords)
      if (record.kind === "completion") mark(record.habitId, record.date);
    return dates;
  }, [entries, habitRecords, lens, owner]);
  const dates = useMemo(() => monthDates(month), [month]);
  const daily = useMemo(
    () =>
      entries
        .filter((e) => e.date === date)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [entries, date],
  );
  const calendar = useMemo(
    () => (
      <JournalTransition changeKey={month}>
        <View
          style={{ backgroundColor: c.surface, borderRadius: 25, padding: 12 }}
        >
          <View style={{ flexDirection: "row" }}>
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <JListText
                key={i}
                style={{
                  width: "14.285%",
                  textAlign: "center",
                  fontSize: 12,
                  color: c.muted,
                }}
              >
                {d}
              </JListText>
            ))}
          </View>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}
          >
            {dates.map((day, i) => (
              <View
                key={day || `empty-${i}`}
                style={{ width: "14.285%", height: 53 }}
              >
                {day && (
                  <Pressable
                    android_ripple={{ color: "#858BB025" }}
                    accessibilityRole="button"
                    accessibilityLabel={`Journal date ${day}`}
                    accessibilityState={{
                      selected: day === date,
                      disabled: day > today,
                    }}
                    disabled={day > today}
                    onPress={() => setDate(day)}
                    style={{
                      flex: 1,
                      borderRadius: 17,
                      backgroundColor: day === date ? c.soft : "transparent",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 3,
                      opacity: day > today ? 0.25 : 1,
                    }}
                  >
                    <JListText
                      style={{
                        fontFamily:
                          day === date
                            ? "Nunito_800ExtraBold"
                            : "Nunito_500Medium",
                      }}
                    >
                      {Number(day.slice(-2))}
                    </JListText>
                    <View style={{ height: 4 }}>
                      {datesWithEntries.has(day) && (
                        <View
                          testID={`logged-dot-${day}`}
                          style={{
                            height: 4,
                            width: 4,
                            borderRadius: 2,
                            backgroundColor: c.orange,
                          }}
                        />
                      )}
                    </View>
                  </Pressable>
                )}
              </View>
            ))}
          </View>
        </View>
      </JournalTransition>
    ),
    [month, date, dates, datesWithEntries, today, c],
  );
  return (
    <JournalScreen title="Your days, held gently.">
      <JournalLens value={lens} onChange={setLens} />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Pressable
          android_ripple={{ color: "#858BB025" }}
          accessibilityRole="button"
          accessibilityLabel={showCalendar ? "Previous month" : "Previous week"}
          onPress={() => pageCalendar(-1)}
          style={{ padding: 12 }}
        >
          <AppIcon name="back" color={c.ink} />
        </Pressable>
        <JListText style={{ fontFamily: "Nunito_700Bold", fontSize: 18 }}>
          {new Date(month + "-01T12:00:00Z").toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </JListText>
        <Pressable
          android_ripple={{ color: "#858BB025" }}
          accessibilityRole="button"
          accessibilityLabel={showCalendar ? "Next month" : "Next week"}
          disabled={nextDisabled}
          accessibilityState={{ disabled: nextDisabled }}
          onPress={() => pageCalendar(1)}
          style={{ padding: 12, opacity: nextDisabled ? 0.3 : 1 }}
        >
          <AppIcon name="next" color={c.ink} />
        </Pressable>
      </View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Pressable
          accessibilityRole="link"
          accessibilityState={{ expanded: showCalendar }}
          onPress={() => {
            if (motion)
              LayoutAnimation.configureNext(
                LayoutAnimation.Presets.easeInEaseOut,
              );
            setShowCalendar(!showCalendar);
          }}
        >
          <JListText style={{ color: c.lavender, fontSize: 13 }}>
            {showCalendar ? "Use date strip" : "Show month calendar"}
          </JListText>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() => setDate(today)}
          style={{ paddingVertical: 6 }}
        >
          <JListText style={{ color: c.lavender, fontSize: 13 }}>
            Back to today
          </JListText>
        </Pressable>
      </View>
      <CalendarSwipe
        onPage={(direction) => {
          if (direction < 0 || !nextDisabled) pageCalendar(direction);
        }}
      >
        {showCalendar ? (
          calendar
        ) : (
          <DateStrip
            date={date}
            today={today}
            onSelect={setDate}
            marked={datesWithEntries}
          />
        )}
      </CalendarSwipe>
      {lens === "moods" ? (
        <View style={{ gap: 8 }}>
          <JListText style={[s.eyebrow, { color: c.muted }]}>
            {date === today ? "TODAY" : date} · {daily.length}{" "}
            {daily.length === 1 ? "MOMENT" : "MOMENTS"}
          </JListText>
          <JournalTimeline
            entries={daily}
            timezone={timezone}
            onSelect={setOpen}
          />
          {!daily.length && (
            <JListText style={{ marginVertical: 18, color: c.muted }}>
              No moments for this day.{" "}
              {canWrite
                ? "Write what you remember."
                : "Past-date logging is included with Pro. Your existing moments are always readable."}
            </JListText>
          )}
          <View style={s.pair}>
            <View style={s.half}>
              <JAction
                label={canWrite ? "Add a moment" : "Past moments · Pro"}
                onPress={() => (canWrite ? setWriting(true) : showPricing())}
              />
            </View>
          </View>
        </View>
      ) : (
        <HabitsPanel
          mode="history"
          owner={owner}
          today={today}
          date={date}
          onEntry={setOpen}
        />
      )}
      <FeedbackToast message={error || failure} />
      {writing && (
        <JournalEditor
          key={owner + date}
          owner={owner}
          date={date}
          mood={null}
          onClose={() => setWriting(false)}
        />
      )}
      <EntryDetail
        entry={open}
        onClose={() => setOpen(null)}
        onDelete={
          open
            ? () =>
                confirmAction(
                  "Delete this journal moment?",
                  "This removes the moment from this device. Its daily recap will need refreshing.",
                  () => {
                    void useJournal
                      .getState()
                      .remove(owner, open.id)
                      .then(() => setOpen(null))
                      .catch(() =>
                        setFailure("This moment could not be deleted."),
                      );
                  },
                )
            : undefined
        }
      />
    </JournalScreen>
  );
}
export function JournalSettings() {
  const { upgrade } = useLocalSearchParams<{ upgrade?: string }>();
  useEffect(() => {
    if (upgrade !== "widgets") return;
    showPricing();
    router.setParams({ upgrade: undefined });
  }, [upgrade]);
  const c = useJournalColors();
  const store = useDaywriteStore();
  const [section, setSection] = useState("");
  const [name, setName] = useState(store.data.preferences.displayName);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [timezone, setTimezone] = useState(store.data.preferences.timezone);
  useEffect(() => {
    void authService
      .getSession()
      .then((s) => setEmail(s?.user.email || ""))
      .catch(() => {});
  }, [store.data.ownerId]);
  const update = async (
    patch: Parameters<typeof store.updatePreferences>[0],
  ) => {
    try {
      await store.updatePreferences(patch);
    } catch {
      setError("This preference could not be saved. Try again.");
    }
  };
  return (
    <JournalScreen
      title={section ? undefined : "A space that feels like you."}
      breadcrumb={section ? `Settings / ${section}` : undefined}
      back={!!section}
      onBack={() => setSection("")}
    >
      <SignInBanner />
      {!section ? (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 16,
              paddingVertical: 12,
            }}
          >
            <View
              style={{
                height: 62,
                width: 62,
                borderRadius: 31,
                backgroundColor: c.soft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <JListText style={{ fontSize: 24 }}>
                {(store.data.preferences.displayName || "Y")
                  .slice(0, 1)
                  .toUpperCase()}
              </JListText>
            </View>
            <View style={{ flex: 1 }}>
              <JListText style={s.heading}>
                {store.data.preferences.displayName || "Your journal"}
              </JListText>
              <JListText style={{ color: c.muted, fontSize: 12 }}>
                {email || "A private space on this device"}
              </JListText>
            </View>
          </View>
          <JListText style={[s.eyebrow, { color: c.muted }]}>
            PREFERENCES
          </JListText>
          {settingsSections.map(({ label, icon }) => (
            <Pressable
              android_ripple={{ color: "#858BB025" }}
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => label === "AI Usage" ? router.push("/settings/ai-usage") : setSection(label)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                paddingVertical: 17,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
              }}
            >
              <>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    backgroundColor: c.soft,
                    borderRadius: 15,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AppIcon name={icon} size={22} color={c.lavender} />
                </View>
                <JListText style={{ flex: 1 }}>{label}</JListText>
                <AppIcon name="next" size={18} color={c.muted} />
              </>
            </Pressable>
          ))}
          <JListText style={{ fontSize: 12, color: c.muted, marginTop: 18 }}>
            A journal, not a scorecard. Your feelings don’t need fixing.
          </JListText>
        </>
      ) : section === "Cloud & subscriptions" ? (
        <IntegrationSettings />
      ) : section === "Account" ? (
        <>
          <JListText style={{ color: c.muted }}>
            WHAT SHOULD WE CALL YOU?
          </JListText>
          <TextInput
            accessibilityLabel="Your name"
            value={name}
            onChangeText={setName}
            maxLength={80}
            style={[
              s.input,
              {
                color: c.ink,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
                paddingBottom: 12,
              },
            ]}
          />
          <JAction
            label="Save name"
            onPress={() => {
              void update({ displayName: name.trim() });
            }}
          />
          <JListText>Journal timezone (IANA name)</JListText>
          <TextInput
            accessibilityLabel="Journal timezone"
            value={timezone}
            onChangeText={setTimezone}
            autoCapitalize="none"
            style={[s.input, { color: c.ink }]}
          />
          <JAction
            label="Save timezone"
            secondary
            onPress={() => {
              void update({ timezone: timezone.trim() });
            }}
          />
          <JListText style={{ color: c.muted, fontSize: 12 }}>
            Entries keep the timezone recorded when saved. Your current day and
            day-end recaps follow this setting.
          </JListText>
          <JListText>
            {email ||
              "Sign in with Google to back up moments in your account journal."}
          </JListText>
          <JAction
            label={email ? "Sign out" : "Continue with Google"}
            secondary
            onPress={() => {
              if (email)
                void authService
                  .signOut(store.data.ownerId)
                  .then(() => router.replace("/auth"))
                  .catch(() => setError("Sign-out could not finish."));
              else router.push("/auth");
            }}
          />
          {!!email && (
            <JAction
              label="Delete account"
              secondary
              onPress={() => router.push("/settings/delete-account")}
            />
          )}
        </>
      ) : section === "Appearance" ? (
        <>
          <JListText style={s.heading}>Keep it comfortable.</JListText>
          {(["light", "dark", "system"] as const).map((mode) => (
            <Pressable
              android_ripple={{ color: "#858BB025" }}
              accessibilityRole="button"
              accessibilityLabel={mode}
              accessibilityState={{
                selected:
                  (store.data.preferences.appearance || "system") === mode,
              }}
              key={mode}
              onPress={() => {
                void update({ appearance: mode });
              }}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                paddingVertical: 18,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
              }}
            >
              <JListText style={{ textTransform: "capitalize" }}>
                {mode}
              </JListText>
              <JListText>
                {(store.data.preferences.appearance || "system") === mode
                  ? "✓"
                  : "○"}
              </JListText>
            </Pressable>
          ))}
          <JListText style={s.heading}>Choose your palette.</JListText>
          <JListText style={{ color: c.muted }}>
            Light, dark and the Sage palette are free. More palettes come with
            verified Pro.
          </JListText>
          {(
            [
              ["mint", "DayWrite · Free"],
              ["sage", "Sage · Free"],
              ["sunrise", "Peach sunrise · Pro"],
              ["aurora", "Lavender dusk · Pro"],
            ] as const
          ).map(([theme, label]) => {
            const locked =
              !["mint", "sage"].includes(theme) && !hasPro(store.entitlement);
            return (
              <Pressable
                android_ripple={{ color: "#858BB025" }}
                key={theme}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{
                  selected: store.data.preferences.theme === theme,
                }}
                onPress={() => {
                  if (locked) {
                    showPricing();
                    return;
                  }
                  void update({ theme });
                }}
                style={{
                  paddingVertical: 18,
                  borderBottomWidth: 1,
                  borderBottomColor: c.line,
                  opacity: locked ? 0.55 : 1,
                }}
              >
                <JListText>
                  {store.data.preferences.theme === theme ? "✓ " : ""}
                  {label}
                  {locked ? " · Locked" : ""}
                </JListText>
              </Pressable>
            );
          })}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <JListText>Reduce motion</JListText>
            <Switch
              value={store.data.preferences.reducedMotion}
              onValueChange={(value) => {
                void update({ reducedMotion: value });
              }}
            />
          </View>
        </>
      ) : section === "Privacy" ? (
        <>
          <JListText style={s.heading}>Your words belong to you.</JListText>
          <JListText>
            Moments are saved on this device and backed up to your DayWrite
            account when signed in. Android storage uses the app’s encrypted
            database. Private save skips entry-level AI.
          </JListText>
          <JListText>
            AI is optional. Reflect with AI sends relevant journal and habit
            context, the current entry and chosen mood. Keep it private saves
            without an entry-level AI request. Separately, Insights controls
            daily recaps, which share all moments from completed days. Weekly
            reflections and recap email have their own sharing controls.
            Privately saved moments can be included when those features are
            used.
          </JListText>
          <JListText>
            Voice uses your OS speech service, which may process audio remotely.
            DayWrite does not store raw audio. Journal text and emotions are not
            sent to product analytics.
          </JListText>
          <JListText style={{ color: c.muted }}>
            Check Cloud & subscriptions before clearing app storage. Only synced
            moments can be restored. Recap email uses Brevo; cloud notifications
            use Firebase. Android widgets display activity counts on your home
            screen.
          </JListText>
        </>
      ) : (
        <>
          <JListText style={s.heading}>
            Feel it. Name it.{`\n`}Give it a little room.
          </JListText>
          <JListText>
            DayWrite is a small place to record emotions, notice moments and
            keep what you learn. Mood suggestions are reflections to review,
            never medical assessments.
          </JListText>
          <JListText style={{ color: c.muted }}>
            Made for ordinary days, too.
          </JListText>
          <JListText style={{ fontFamily: "Nunito_700Bold" }}>
            Fluent Emoji Animated, Lucide Animated, AnimateIcons and Feather
          </JListText>
          <JListText style={{ color: c.muted, fontSize: 12 }}>
            MIT License{"\n\n"}
            Copyright (c) Microsoft Corporation.{"\n"}
            Copyright (c) 2025 Avijit Dey.{"\n"}
            Copyright (c) 2013-present Cole Bemis.{"\n\n"}
            Permission is hereby granted, free of charge, to any person
            obtaining a copy of this software and associated documentation files
            (the "Software"), to deal in the Software without restriction,
            including without limitation the rights to use, copy, modify, merge,
            publish, distribute, sublicense, and/or sell copies of the Software,
            and to permit persons to whom the Software is furnished to do so,
            subject to the following conditions:{"\n\n"}
            The above copyright notice and this permission notice shall be
            included in all copies or substantial portions of the Software.
            {"\n\n"}
            THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
            EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
            MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
            NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
            BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
            ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
            CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
            SOFTWARE.
          </JListText>
          <JListText style={{ fontFamily: "Nunito_700Bold" }}>
            Lucide Icons
          </JListText>
          <JListText style={{ color: c.muted, fontSize: 12 }}>
            ISC License{"\n\n"}
            Copyright (c) 2026 Lucide Icons and Contributors{"\n\n"}
            Permission to use, copy, modify, and/or distribute this software for
            any purpose with or without fee is hereby granted, provided that the
            above copyright notice and this permission notice appear in all
            copies.{"\n\n"}
            THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL
            WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED
            WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE
            AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL
            DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA
            OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
            TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
            PERFORMANCE OF THIS SOFTWARE.
          </JListText>
        </>
      )}
      <FeedbackToast message={error} />
    </JournalScreen>
  );
}
