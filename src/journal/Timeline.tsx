import { memo } from "react";
import { Pressable, View } from "react-native";
import type { Entry } from "./model";
import { moodPalette } from "./metrics";
import { JListText, MoodFace, useJournalColors } from "./ui";
// Shared timeline keeps Home and Logs consistent; decorative faces stay still while scrolling.
export const JournalTimeline = memo(function JournalTimeline({
  entries,
  timezone,
  onSelect,
}: {
  entries: Entry[];
  timezone: string;
  onSelect: (entry: Entry) => void;
}) {
  const c = useJournalColors();
  return (
    <View>
      {entries.map((entry, index) => (
        <View key={entry.id} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ width: 48, alignItems: "center", gap: 9 }}>
            <JListText style={{ fontSize: 10, color: c.muted }}>
              {new Intl.DateTimeFormat(undefined, {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: entry.timezone || timezone,
              }).format(new Date(entry.createdAt))}
            </JListText>
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: entry.mood
                  ? moodPalette[entry.mood]
                  : c.lavender,
              }}
            />
            {index < entries.length - 1 && (
              <View style={{ flex: 1, width: 1, backgroundColor: c.line }} />
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${entry.title}`}
            onPress={() => onSelect(entry)}
            android_ripple={{ color: "#858BB025" }}
            style={{
              flex: 1,
              marginBottom: 16,
              padding: 17,
              borderRadius: 23,
              backgroundColor: c.surface,
              gap: 10,
            }}
          >
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              {entry.mood && (
                <MoodFace mood={entry.mood} size={30} animate={false} />
              )}
              <JListText style={{ flex: 1, fontFamily: "Nunito_700Bold" }}>
                {entry.title}
              </JListText>
            </View>
            <JListText
              numberOfLines={3}
              style={{ fontSize: 13, color: c.muted }}
            >
              {entry.events[0] || entry.text}
            </JListText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {entry.mood && (
                <JListText
                  style={{
                    fontSize: 11,
                    color: c.ink,
                    backgroundColor: c.soft,
                    borderRadius: 9,
                    paddingHorizontal: 9,
                  }}
                >
                  {entry.mood}
                </JListText>
              )}
              {(entry.tags || []).map((tag) => (
                <JListText key={tag} style={{ fontSize: 11, color: c.muted }}>
                  #{tag}
                </JListText>
              ))}
            </View>
          </Pressable>
        </View>
      ))}
    </View>
  );
});
