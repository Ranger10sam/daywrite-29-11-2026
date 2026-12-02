import { Pressable, ScrollView } from "react-native";
import { shiftDay } from "./metrics";
import { JListText, useJournalColors } from "./ui";
export function DateStrip({
  date,
  today,
  onSelect,
  marked,
}: {
  date: string;
  today: string;
  onSelect: (date: string) => void;
  marked: Set<string>;
}) {
  const c = useJournalColors();
  const offset = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  return (
    <ScrollView
      horizontal
      style={{ height: 100, maxHeight: 100, flexGrow: 0, flexShrink: 0 }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
    >
      {Array.from({ length: 7 }, (_, i) => shiftDay(date, i - offset)).map(
        (day) => (
          <Pressable
            key={day}
            accessibilityRole="button"
            accessibilityLabel={`Journal date ${day}`}
            accessibilityState={{
              selected: day === date,
              disabled: day > today,
            }}
            disabled={day > today}
            onPress={() => onSelect(day)}
            style={{
              width: 52,
              paddingVertical: 13,
              borderRadius: 25,
              alignItems: "center",
              gap: 5,
              backgroundColor: day === date ? c.soft : c.surface,
              opacity: day > today ? 0.35 : 1,
              borderWidth: 1,
              borderColor: day === date ? c.lavender : "transparent",
            }}
          >
            <JListText style={{ fontSize: 11, color: c.muted }}>
              {new Intl.DateTimeFormat(undefined, {
                weekday: "short",
                timeZone: "UTC",
              }).format(new Date(`${day}T12:00:00Z`))}
            </JListText>
            <JListText
              style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 19 }}
            >
              {Number(day.slice(-2))}
            </JListText>
            <JListText
              style={{
                fontSize: 9,
                color: marked.has(day) ? c.lavender : "transparent",
              }}
            >
              ●
            </JListText>
          </Pressable>
        ),
      )}
    </ScrollView>
  );
}
