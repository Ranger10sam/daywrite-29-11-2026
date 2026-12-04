import { Fragment as ReactFragment, memo, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import Svg, {
  Path,
  Circle,
  Line,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
} from "react-native-svg";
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
  const [range, setRange] = useState(1);
  const [selectedDate, selectDate] = useState(today);
  const [selectedMood, selectMood] = useState<Entry["mood"]>(null);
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
  const x = (i: number) => (range === 1 ? 150 : 16 + (i * 268) / (range - 1));
  const dayMoods = days.map((day) => [
    ...new Set(
      withMood
        .filter((entry) => entry.date === day.date)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((entry) => entry.mood!),
    ),
  ]);
  const points =
    range === 1
      ? [
          withMood
            .slice()
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .map((entry, index) => ({
              date: entry.date,
              mood: entry.mood!,
              x:
                withMood.length === 1
                  ? 150
                  : 16 + (268 * index) / (withMood.length - 1),
            })),
        ]
      : dayMoods.map((items, i) =>
          items.map((mood, j) => ({
            mood,
            date: days[i]!.date,
            x:
              x(i) +
              (items.length === 1
                ? 0
                : (j / (items.length - 1) - 0.5) * Math.min(23, 200 / range)),
          })),
        );
  // Empty days split the curve. Every dot represents a recorded mood on that day.
  const runs: (typeof points)[number][] = [];
  let run: (typeof points)[number] = [];
  for (const day of points) {
    if (!day.length) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(...day);
  }
  if (run.length) runs.push(run);
  const curves = runs
    .filter((run) => run.length > 1)
    .map((run) => {
      const curve = run.reduce((path, point, i) => {
        const prev = run[i - 1];
        if (!prev) return `M ${point.x} ${y(point.mood)}`;
        const mid = (prev.x + point.x) / 2;
        return (
          path +
          ` C ${mid} ${y(prev.mood)}, ${mid} ${y(point.mood)}, ${point.x} ${y(point.mood)}`
        );
      }, "");
      return {
        curve,
        fill: curve + ` L ${run.at(-1)!.x} 153 L ${run[0]!.x} 153 Z`,
      };
    });
  const chosenMood =
    selectedMood &&
    points
      .flat()
      .some(
        (point) => point.date === selected.date && point.mood === selectedMood,
      )
      ? selectedMood
      : selected.mood;
  const canRevisit = selected.count > 0 && selected.date < today;
  return (
    <View style={{ gap: 18 }}>
      <JListText style={s.heading}>Your mood, in moments.</JListText>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[1, 7, 30].map((n) => (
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
            <JListText>
              {n === 1 ? "Today" : n === 7 ? "This week" : "30 days"}
            </JListText>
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
          Tap a mood point or date to explore your check-ins.
        </JListText>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Svg width="100%" height={182} viewBox="-40 0 340 162">
              <Defs>
                <LinearGradient id="mood-area" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={c.lavender} stopOpacity={0.3} />
                  <Stop offset="1" stopColor={c.lavender} stopOpacity={0.01} />
                </LinearGradient>
              </Defs>
              {moods.map((mood) => (
                <ReactFragment key={mood}>
                  <SvgText x={-38} y={y(mood) + 3} fontSize={10} fill={c.muted}>
                    {mood}
                  </SvgText>
                  <Line
                    x1={7}
                    x2={293}
                    y1={y(mood)}
                    y2={y(mood)}
                    stroke={c.line}
                    strokeDasharray="3 5"
                  />
                </ReactFragment>
              ))}
              {curves.map(({ curve, fill }) => (
                <ReactFragment key={curve}>
                  <Path d={fill} fill="url(#mood-area)" />
                  <Path
                    d={curve}
                    fill="none"
                    stroke={c.ink}
                    strokeWidth={2.5}
                  />
                </ReactFragment>
              ))}
              {points.flat().map((point) => {
                const choose = () => {
                  selectDate(point.date);
                  selectMood(point.mood);
                };
                const active =
                  point.date === selected.date && point.mood === chosenMood;
                return (
                  <ReactFragment key={point.date + point.mood + point.x}>
                    <Circle
                      cx={point.x}
                      cy={y(point.mood)}
                      r={10}
                      fill="transparent"
                      {...(Platform.OS === "web"
                        ? { onClick: choose }
                        : { onPress: choose })}
                    />
                    <Circle
                      cx={point.x}
                      cy={y(point.mood)}
                      r={active ? 6 : 4}
                      fill={moodPalette[point.mood]}
                      stroke={c.surface}
                      strokeWidth={2}
                      pointerEvents="none"
                    />
                    {active && (
                      <SvgText
                        x={point.x}
                        y={y(point.mood) - 10}
                        textAnchor="middle"
                        fontWeight="bold"
                        fontSize={9}
                        fill={c.ink}
                        pointerEvents="none"
                      >
                        {point.mood}
                      </SvgText>
                    )}
                  </ReactFragment>
                );
              })}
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
              onPress={() => {
                selectDate(d.date);
                selectMood(null);
              }}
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
          disabled={!canRevisit}
          onPress={() => onDay(selected.date)}
          style={{ paddingVertical: 10 }}
        >
          <JListText style={{ fontFamily: "Nunito_700Bold" }}>
            {selected.date} · {chosenMood || "No mood logged"}
          </JListText>
          <JListText style={{ fontSize: 12, color: c.muted }}>
            {selected.count
              ? `${selected.count} ${tag ? "tagged " : ""}${selected.count === 1 ? "moment" : "moments"}${canRevisit ? " · Revisit day" : ""}`
              : "No entries for this selection. Gaps are part of life."}
          </JListText>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          { label: "Moments", value: scoped.length, color: "#F4DEB2" },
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
            Tap a tag to filter the graph and mood mix. Counts are moments, not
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
                  {t} · {count}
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
