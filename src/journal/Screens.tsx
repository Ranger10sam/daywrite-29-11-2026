import { useEffect, useState } from "react";
import {
  View,
  Pressable,
  TextInput,
  Modal,
  ScrollView,
  Switch,
} from "react-native";
import { router } from "expo-router";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { localDate } from "../core/schedule";
import { authService } from "../services/auth";
import { confirmAction } from "../components/ui";
import {
  JournalScreen,
  JListText,
  JAction,
  MoodFace,
  MoodPicker,
  useJournalColors,
  journalStyles as s,
} from "./ui";
import { useJournal } from "./store";
import { JournalEditor } from "./Editor";
import { monthDates, shiftMonth, type Entry } from "./model";
function useEntries() {
  const owner = useDaywriteStore((s) => s.data.ownerId);
  const timezone = useDaywriteStore((s) => s.data.preferences.timezone);
  const state = useJournal();
  useEffect(() => {
    void useJournal.getState().load(owner);
  }, [owner]);
  return {
    ...state,
    owner,
    today: localDate(new Date(), timezone),
    entries: state.owner === owner ? state.entries : [],
  };
}
function EntryRow({ entry, onPress }: { entry: Entry; onPress: () => void }) {
  const c = useJournalColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${entry.title}`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        gap: 14,
        alignItems: "center",
        paddingVertical: 17,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}
    >
      {entry.mood ? (
        <MoodFace mood={entry.mood} size={42} />
      ) : (
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: c.soft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <JListText>✧</JListText>
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <JListText style={{ fontFamily: "Nunito_700Bold" }}>
          {entry.title}
        </JListText>
        <JListText numberOfLines={1} style={{ fontSize: 12, color: c.muted }}>
          {entry.mood || "Just reflecting"} ·{" "}
          {new Date(entry.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </JListText>
      </View>
      <JListText style={{ color: c.muted }}>↗</JListText>
    </Pressable>
  );
}
export function JournalHome() {
  const c = useJournalColors();
  const { entries, owner, today, error } = useEntries();
  const p = useDaywriteStore((s) => s.data.preferences);
  const [googleName, setGoogleName] = useState("");
  const [mood, setMood] = useState<Entry["mood"]>(null);
  const [writing, setWriting] = useState(false);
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
  const todayEntries = entries.filter((e) => e.date === today);
  return (
    <JournalScreen>
      <View style={{ gap: 8 }}>
        <JListText style={{ color: c.muted }}>
          {greeting}, {p.displayName || googleName || "friend"}
        </JListText>
        <JListText
          accessibilityRole="header"
          style={{
            fontSize: 35,
            lineHeight: 43,
            fontFamily: "Nunito_800ExtraBold",
            letterSpacing: -1.3,
          }}
        >
          A softer place{`\n`}to land.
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
          label="Write a little, feel a little lighter"
          onPress={() => setWriting(true)}
        />
      </View>
      <View style={{ gap: 12 }}>
        <JListText style={s.heading}>A moment for yourself</JListText>
        <View style={s.pair}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Write about a moment"
            onPress={() => setWriting(true)}
            style={{
              flex: 1,
              padding: 18,
              borderRadius: 22,
              backgroundColor: c.soft,
              gap: 10,
            }}
          >
            <JListText style={{ fontSize: 25 }}>✧</JListText>
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              What stayed{`\n`}with you?
            </JListText>
            <JListText style={{ fontSize: 12, color: c.muted }}>
              An event, big or small
            </JListText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Write about a learning"
            onPress={() => setWriting(true)}
            style={{
              flex: 1,
              padding: 18,
              borderRadius: 22,
              backgroundColor: c.surface,
              gap: 10,
            }}
          >
            <JListText style={{ fontSize: 25, color: c.orange }}>☀</JListText>
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              Something{`\n`}you learned
            </JListText>
            <JListText style={{ fontSize: 12, color: c.muted }}>
              A thought worth keeping
            </JListText>
          </Pressable>
        </View>
      </View>
      <View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <JListText style={s.heading}>Today’s pages</JListText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="See all journal logs"
            onPress={() => router.navigate("/(tabs)/logs")}
            style={{ padding: 10 }}
          >
            <JListText style={{ color: c.lavender }}>See all ↗</JListText>
          </Pressable>
        </View>
        {todayEntries.length ? (
          todayEntries
            .slice(0, 3)
            .map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                onPress={() => router.navigate("/(tabs)/logs")}
              />
            ))
        ) : (
          <JListText style={{ color: c.muted, marginTop: 12 }}>
            A blank page is an invitation. Begin whenever you’re ready.
          </JListText>
        )}
      </View>
      {!!error && <JListText>{error}</JListText>}
      {writing && (
        <JournalEditor
          key={owner}
          owner={owner}
          date={today}
          mood={mood}
          onClose={() => setWriting(false)}
        />
      )}
    </JournalScreen>
  );
}
export function JournalLogs() {
  const c = useJournalColors();
  const { entries, owner, today, error } = useEntries();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState<Entry | null>(null);
  const [writing, setWriting] = useState(false);
  const [failure, setFailure] = useState("");
  const dates = monthDates(month);
  const daily = entries
    .filter((e) => e.date === date)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <JournalScreen title="Your days, held gently.">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => {
            const next = shiftMonth(month, -1);
            setMonth(next);
            setDate(`${next}-01`);
          }}
          style={{ padding: 12 }}
        >
          <JListText>←</JListText>
        </Pressable>
        <JListText style={{ fontFamily: "Nunito_700Bold", fontSize: 18 }}>
          {new Date(month + "-01T12:00:00Z").toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </JListText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          onPress={() => {
            const next = shiftMonth(month, 1);
            setMonth(next);
            setDate(`${next}-01`);
          }}
          style={{ padding: 12 }}
        >
          <JListText>→</JListText>
        </Pressable>
      </View>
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
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
          {dates.map((day, i) => (
            <View
              key={day || `empty-${i}`}
              style={{ width: "14.285%", height: 53 }}
            >
              {day && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Journal date ${day}`}
                  accessibilityState={{ selected: day === date }}
                  onPress={() => setDate(day)}
                  style={{
                    flex: 1,
                    borderRadius: 17,
                    backgroundColor: day === date ? c.soft : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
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
                  <View
                    style={{
                      height: 4,
                      width: 4,
                      borderRadius: 2,
                      backgroundColor: entries.some((e) => e.date === day)
                        ? c.orange
                        : "transparent",
                    }}
                  />
                </Pressable>
              )}
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <JListText style={[s.eyebrow, { color: c.muted }]}>
          {date === today ? "TODAY" : date} · {daily.length}{" "}
          {daily.length === 1 ? "PAGE" : "PAGES"}
        </JListText>
        {daily.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            onPress={() => setOpen(entry)}
          />
        ))}
        {!daily.length && (
          <JListText style={{ marginVertical: 18, color: c.muted }}>
            No pages for this day. You can still write what you remember.
          </JListText>
        )}
        <View style={s.pair}>
          <View style={s.half}>
            <JAction label="Add a page" onPress={() => setWriting(true)} />
          </View>
          <View style={s.half}>
            <JAction
              label="Back to today"
              secondary
              onPress={() => {
                setDate(today);
                setMonth(today.slice(0, 7));
              }}
            />
          </View>
        </View>
      </View>
      {!!(error || failure) && <JListText>{error || failure}</JListText>}
      {writing && (
        <JournalEditor
          key={owner + date}
          owner={owner}
          date={date}
          mood={null}
          onClose={() => setWriting(false)}
        />
      )}
      <Modal
        visible={!!open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(26,27,37,.4)",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: "92%",
              height: "88%",
              backgroundColor: c.bg,
              borderRadius: 28,
              padding: 24,
            }}
          >
            <ScrollView contentContainerStyle={{ gap: 20 }}>
              {open && (
                <>
                  <JListText style={{ color: c.muted }}>{open.date}</JListText>
                  <JListText style={s.heading}>{open.title}</JListText>
                  {open.mood && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <MoodFace mood={open.mood} />
                      <JListText style={{ textTransform: "capitalize" }}>
                        {open.mood}
                      </JListText>
                    </View>
                  )}
                  <JListText>{open.text}</JListText>
                  {!!open.summary && (
                    <JListText style={{ color: c.muted }}>
                      {open.summary}
                    </JListText>
                  )}
                  {(
                    [
                      ["Emotions", open.emotions],
                      ["Moments", open.events],
                      ["Learnings", open.learnings],
                    ] as const
                  )
                    .filter(([, items]) => items.length)
                    .map(([title, items]) => (
                      <View key={title} style={{ gap: 8 }}>
                        <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                          {title}
                        </JListText>
                        {items.map((text, i) => (
                          <JListText key={i}>· {text}</JListText>
                        ))}
                      </View>
                    ))}
                  <View style={s.pair}>
                    <View style={s.half}>
                      <JAction
                        label="Close page"
                        onPress={() => setOpen(null)}
                      />
                    </View>
                    <View style={s.half}>
                      <JAction
                        label="Delete page"
                        secondary
                        onPress={() =>
                          confirmAction(
                            "Delete this journal page?",
                            "This removes the page from this device.",
                            () => {
                              void useJournal
                                .getState()
                                .remove(owner, open.id)
                                .then(() => setOpen(null))
                                .catch(() =>
                                  setFailure("This page could not be deleted."),
                                );
                            },
                          )
                        }
                      />
                    </View>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </JournalScreen>
  );
}
export function JournalSettings() {
  const c = useJournalColors();
  const store = useDaywriteStore();
  const [section, setSection] = useState("");
  const [name, setName] = useState(store.data.preferences.displayName);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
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
      title={section || "A space that feels like you."}
      back={!!section}
      onBack={() => setSection("")}
    >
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
          {[
            ["Account", "◎"],
            ["Appearance", "◐"],
            ["Privacy", "✧"],
            ["About Daywrite", "☀"],
          ].map(([label, icon]) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => setSection(label!)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                paddingVertical: 17,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  backgroundColor: c.soft,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <JListText>{icon}</JListText>
              </View>
              <JListText style={{ flex: 1 }}>{label}</JListText>
              <JListText style={{ color: c.muted }}>›</JListText>
            </Pressable>
          ))}
          <JListText style={{ fontSize: 12, color: c.muted, marginTop: 18 }}>
            A journal, not a scorecard. Your feelings don’t need fixing.
          </JListText>
        </>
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
          <JListText>
            {email ||
              "Google sign-in keeps your identity separate from your device-only journal."}
          </JListText>
          <JAction
            label={email ? "Sign out" : "Continue with Google"}
            secondary
            onPress={() => {
              if (email)
                void authService
                  .signOut(store.data.ownerId)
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
              accessibilityRole="button"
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
            Pages are saved on this device, separated by account. Android
            storage uses the app’s encrypted database. This MVP does not sync
            journal pages to the cloud.
          </JListText>
          <JListText>
            AI is optional. Only choosing Reflect with AI sends the current
            entry for extraction. It does not receive your entire journal.
            Choose Keep it private to save without AI.
          </JListText>
          <JListText>
            Voice uses your OS speech service, which may process audio remotely.
            Daywrite does not store raw audio. Journal text and emotions are not
            sent to product analytics.
          </JListText>
          <JListText style={{ color: c.muted }}>
            Device-only storage means uninstalling the app or losing the device
            can lose your pages. Cloud backup is not part of this MVP.
          </JListText>
        </>
      ) : (
        <>
          <JListText style={s.heading}>
            Feel it. Name it.{`\n`}Give it a little room.
          </JListText>
          <JListText>
            Daywrite is a small place to record emotions, notice moments and
            keep what you learn. Mood suggestions are reflections to review,
            never medical assessments.
          </JListText>
          <JListText style={{ color: c.muted }}>
            Made for ordinary days, too.
          </JListText>
        </>
      )}
      {!!error && <JListText>{error}</JListText>}
    </JournalScreen>
  );
}
