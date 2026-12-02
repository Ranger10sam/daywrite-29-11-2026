import { memo, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import Svg, { Path, Circle, Line } from "react-native-svg";
import type { Entry } from "./model";
import { moods } from "./model";
import { moodDays, moodPalette, shiftDay } from "./metrics";
import { JListText, useJournalColors, journalStyles as s } from "./ui";

export const MoodOverview = memo(function MoodOverview({
  entries,
  today,
  onDay,
}: {
  entries: Entry[];
  today: string;
  onDay: (date: string) => void;
}) {
  const c = useJournalColors();
  const [range, setRange] = useState(7);
  const [selectedDate, selectDate] = useState(today);
  const [tag, setTag] = useState<string | null>(null);
  const scoped = useMemo(
    () =>
      entries.filter(
        (e) =>
          e.date <= today &&
          e.date >= shiftDay(today, 1 - range) &&
          (!tag || e.tags?.includes(tag)),
      ),
    [entries, today, range, tag],
  );
  const days = useMemo(
    () => moodDays(scoped, today, range),
    [scoped, today, range],
  );
  const selected =
    days.find((d) => d.date === selectedDate) || days[days.length - 1]!;
  const withMood = scoped.filter((e) => e.mood);
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries)
      if (e.date <= today && e.date >= shiftDay(today, 1 - range))
        for (const t of new Set(e.tags || []))
          counts.set(t, (counts.get(t) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [entries, today, range]);
  const y = (mood: NonNullable<Entry["mood"]>) => 22 + moods.indexOf(mood) * 29;
  const x = (i: number) => 18 + (i * 264) / (range - 1);
  // Start a fresh path after gaps; curves remain between actual categorical observations.
  let path = "";
  days.forEach((day, i) => {
    if (!day.mood) return;
    const prior = days[i - 1];
    path += prior?.mood
      ? ` C ${(x(i - 1) + x(i)) / 2} ${y(prior.mood)}, ${(x(i - 1) + x(i)) / 2} ${y(day.mood)}, ${x(i)} ${y(day.mood)}`
      : ` M ${x(i)} ${y(day.mood)}`;
  });
  return (
    <View style={{ gap: 18 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <JListText style={s.heading}>Your mood, in moments.</JListText>
        <JListText style={{ fontSize: 12, color: c.muted }}>
          {scoped.length} {scoped.length === 1 ? "page" : "pages"}
        </JListText>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[7, 30].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityState={{ selected: range === n }}
            accessibilityLabel={`Show ${n} days`}
            onPress={() => setRange(n)}
            style={{
              flex: 1,
              padding: 10,
              borderRadius: 20,
              backgroundColor: range === n ? c.soft : c.surface,
              alignItems: "center",
            }}
          >
            <JListText>{n === 7 ? "This week" : "30 days"}</JListText>
          </Pressable>
        ))}
      </View>
      <View
        style={{
          padding: 16,
          borderRadius: 28,
          backgroundColor: c.surface,
          gap: 10,
        }}
      >
        <JListText style={{ fontSize: 12, color: c.muted }}>
          Most logged mood each day · ties use the latest check-in
        </JListText>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View
            style={{
              height: 162,
              justifyContent: "space-between",
              paddingVertical: 10,
              width: 45,
            }}
          >
            {moods.map((m) => (
              <JListText key={m} style={{ fontSize: 10, color: c.muted }}>
                {m}
              </JListText>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <Svg width="100%" height={170} viewBox="0 0 300 162">
              {moods.map((m) => (
                <Line
                  key={m}
                  x1={8}
                  x2={292}
                  y1={y(m)}
                  y2={y(m)}
                  stroke={c.line}
                  strokeDasharray="3 5"
                />
              ))}
              <Path d={path} fill="none" stroke={c.lavender} strokeWidth={3} />
              {days.map(
                (d, i) =>
                  d.mood && (
                    <Circle
                      key={d.date}
                      cx={x(i)}
                      cy={y(d.mood)}
                      r={d.date === selected.date ? 7 : 4}
                      fill={moodPalette[d.mood]}
                      stroke={c.surface}
                      strokeWidth={2}
                      {...(Platform.OS === "web"
                        ? { onClick: () => selectDate(d.date) }
                        : { onPress: () => selectDate(d.date) })}
                    />
                  ),
              )}
            </Svg>
          </View>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {days.map((d) => (
            <Pressable
              key={d.date}
              accessibilityRole="button"
              accessibilityState={{ selected: d.date === selected.date }}
              accessibilityLabel={`Mood on ${d.date}: ${d.mood || "no mood logged"}`}
              onPress={() => selectDate(d.date)}
              style={{
                padding: 9,
                borderRadius: 14,
                backgroundColor: d.date === selected.date ? c.soft : c.bg,
              }}
            >
              <JListText style={{ fontSize: 11 }}>
                {d.date.slice(5)}
                {d.mood ? " •" : ""}
              </JListText>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          disabled={!selected.count}
          onPress={() => onDay(selected.date)}
          style={{ paddingVertical: 10 }}
        >
          <JListText style={{ fontFamily: "Nunito_700Bold" }}>
            {selected.date} · {selected.mood || "No mood logged"}
          </JListText>
          <JListText style={{ fontSize: 12, color: c.muted }}>
            {selected.count
              ? `${selected.count} ${tag ? "tagged " : ""}${selected.count === 1 ? "page" : "pages"} · Tap to revisit this day`
              : "No entries for this selection. Gaps are part of life."}
          </JListText>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          { label: "Pages", value: scoped.length, color: "#F4DEB2" },
          {
            label: "Days logged",
            value: days.filter((d) => d.count).length,
            color: "#D7E8DD",
          },
          {
            label: "Moods",
            value: new Set(withMood.map((e) => e.mood)).size,
            color: "#E4DBEF",
          },
        ].map((item) => (
          <View
            key={item.label}
            style={{
              flex: 1,
              padding: 14,
              borderRadius: 20,
              backgroundColor: item.color,
            }}
          >
            <JListText
              style={{
                fontSize: 25,
                lineHeight: 30,
                color: "#292B38",
                fontFamily: "Nunito_800ExtraBold",
              }}
            >
              {item.value}
            </JListText>
            <JListText style={{ fontSize: 11, color: "#484754" }}>
              {item.label}
            </JListText>
          </View>
        ))}
      </View>
      <JListText style={s.heading}>A mix of feelings</JListText>
      <JListText style={{ fontSize: 12, color: c.muted }}>
        Share of {withMood.length} entries with a mood · not a wellbeing score
      </JListText>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {moods.map((m) => {
          const count = withMood.filter((e) => e.mood === m).length;
          const pct = withMood.length
            ? Math.round((100 * count) / withMood.length)
            : 0;
          return (
            <View
              key={m}
              accessibilityLabel={`${m}: ${count} entries, ${pct} percent`}
              style={{ flex: 1, gap: 6, alignItems: "center" }}
            >
              <View
                style={{
                  height: 118,
                  width: "100%",
                  borderRadius: 24,
                  backgroundColor: c.line,
                  justifyContent: "flex-end",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    height: pct * 1.18,
                    borderRadius: 24,
                    backgroundColor: moodPalette[m],
                    justifyContent: "flex-end",
                    alignItems: "center",
                    paddingBottom: 8,
                  }}
                ></View>
              </View>
              <JListText style={{ fontSize: 11, fontFamily: "Nunito_700Bold" }}>
                {pct}%
              </JListText>
              <JListText style={{ fontSize: 10, color: c.muted }}>
                {m}
              </JListText>
            </View>
          );
        })}
      </View>
      {(!!tags.length || !!tag) && (
        <>
          <JListText style={s.heading}>The things in your days</JListText>
          <JListText style={{ fontSize: 12, color: c.muted }}>
            Tap a tag to filter the graph and mood mix. Counts are pages, not
            causes.
          </JListText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {tags.map(([t, count]) => (
              <Pressable
                key={t}
                accessibilityRole="button"
                accessibilityState={{ selected: tag === t }}
                onPress={() => setTag(tag === t ? null : t)}
                style={{
                  padding: 11,
                  borderRadius: 18,
                  backgroundColor: tag === t ? c.soft : c.surface,
                }}
              >
                <JListText style={{ fontSize: 12 }}>
                  #{t} · {count}
                </JListText>
              </Pressable>
            ))}
          </View>
          {tag && (
            <Pressable accessibilityRole="button" onPress={() => setTag(null)}>
              <JListText style={{ color: c.lavender }}>
                Clear tag filter
              </JListText>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
});
