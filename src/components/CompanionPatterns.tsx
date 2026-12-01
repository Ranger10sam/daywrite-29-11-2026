import { useReducedMotion } from "react-native-reanimated";
import { useState, useEffect } from "react";
import { Pressable, View, Animated } from "react-native";
import { Card, Chip, Label, Title } from "./ui";
import type { Companion } from "../core/companion-schema";
import { liveActivities } from "../core/companion";
import { useTheme } from "../theme/useTheme";
export function CompanionPatterns({
  c,
  today,
}: {
  c: Companion;
  today: string;
}) {
  const t = useTheme();
  const [days, setDays] = useState(7);
  const [selected, setSelected] = useState(today);
  const dates = Array.from({ length: days }, (_, i) => {
    const date = new Date(today + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - days + 1 + i);
    return date.toISOString().slice(0, 10);
  });
  const activities = liveActivities(c);
  const counts = dates.map(
    (date) => activities.filter((a) => a.date === date).length,
  );
  const max = Math.max(1, ...counts);
  const selectedActivities = activities.filter((a) => a.date === selected);
  const moods = c.checkIns.filter((a) => a.date === selected && a.mood);
  return (
    <Card>
      <Label muted>YOUR RHYTHM, NOT A SCORE</Label>
      <Title small>Life counts, too.</Title>
      <Label muted>
        Recorded moments, including progress and places. An empty day means no
        record, not a failed day.
      </Label>
      <View style={{ flexDirection: "row", gap: 8, marginVertical: 16 }}>
        {[7, 30].map((n) => (
          <Chip
            key={n}
            label={`${n} days`}
            selected={days === n}
            onPress={() => {
              setDays(n);
              setSelected(today);
            }}
          />
        ))}
      </View>
      <View
        style={{
          flexDirection: "row",
          height: 110,
          alignItems: "flex-end",
          gap: days === 7 ? 10 : 3,
        }}
      >
        {dates.map((date, i) => (
          <PatternBar
            key={date}
            accessibilityRole="button"
            accessibilityLabel={`${date}: ${counts[i]} recorded moments`}
            onPress={() => setSelected(date)}
            height={Math.max(5, ((counts[i] ?? 0) / max) * 100)}
            color={date === selected ? t.strong : t.primary}
          />
        ))}
      </View>
      <Label style={{ marginTop: 16 }}>
        {selected} · {selectedActivities.length} recorded moments
      </Label>
      <Label muted>
        {selectedActivities.reduce((n, a) => n + (a.minutes ?? 0), 0)} logged
        minutes
        {moods.length
          ? ` · Check-in: ${moods[moods.length - 1]?.mood}`
          : " · No mood check-in"}
      </Label>
      {selectedActivities.map((a) => (
        <View key={a.id} style={{ marginTop: 12 }}>
          <Label>
            {a.experience?.title ||
              a.contributions
                .map((x) => c.nodes.find((n) => n.id === x.nodeId)?.title)
                .filter(Boolean)
                .join(" · ") ||
              "A small act of consistency"}
          </Label>
          {a.experience?.place && <Label muted>{a.experience.place}</Label>}
        </View>
      ))}
    </Card>
  );
}

function PatternBar({
  height,
  color,
  onPress,
  accessibilityLabel,
}: {
  height: number;
  color: string;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityRole?: "button";
}) {
  const [value] = useState(() => new Animated.Value(5));
  const reduced = useReducedMotion();
  useEffect(() => {
    const animation = Animated.timing(value, {
      toValue: height,
      duration: reduced ? 0 : 450,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [height, reduced, value]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ flex: 1, minHeight: 44, justifyContent: "flex-end" }}
    >
      <Animated.View
        style={{ height: value, backgroundColor: color, borderRadius: 5 }}
      />
    </Pressable>
  );
}
