import { ScrollView, View } from "react-native";
import {
  JAction,
  JListText,
  JournalModal,
  MoodFace,
  useJournalColors,
  journalStyles as s,
} from "./ui";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { RevisitCard } from "./RevisitCard";
import type { Entry } from "./model";

export function EntryDetail({
  entry,
  onClose,
  onDelete,
}: {
  entry: Entry | null;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const c = useJournalColors();
  const timezone = useDaywriteStore((state) => state.data.preferences.timezone);
  if (!entry) return null;
  return (
    <JournalModal onClose={onClose}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
        <JListText style={{ color: c.muted }}>
          {entry.date} · {entry.timezone || timezone}
        </JListText>
        <JListText style={s.heading}>{entry.title}</JListText>
        <JListText style={{ fontSize: 12, color: c.muted }}>
          Recorded{" "}
          {new Intl.DateTimeFormat(undefined, {
            timeZone: entry.timezone || timezone,
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(entry.createdAt))}
        </JListText>
        {entry.mood && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <MoodFace mood={entry.mood} />
            <JListText style={{ textTransform: "capitalize" }}>
              {entry.mood}
            </JListText>
          </View>
        )}
        <JListText>{entry.text}</JListText>
        {!!entry.summary && (
          <JListText style={{ color: c.muted }}>{entry.summary}</JListText>
        )}
        {(
          [
            ["Emotions", entry.emotions],
            ["Moments", entry.events],
            ["Learnings", entry.learnings],
          ] as const
        )
          .filter(
            ([title, items]) =>
              items.length &&
              !(
                title === "Moments" &&
                items.length === 1 &&
                items[0] === entry.text.trim()
              ),
          )
          .map(([title, items]) => (
            <View key={title} style={{ gap: 8 }}>
              <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                {title}
              </JListText>
              {items.map((text, index) => (
                <JListText key={index}>· {text}</JListText>
              ))}
            </View>
          ))}
        {entry.revisit && (
          <RevisitCard owner={entry.ownerId} revisit={entry.revisit} />
        )}
        {!!entry.tags?.length && (
          <JListText>
            Tags · {entry.tags.map((t) => "#" + t).join("  ")}
          </JListText>
        )}
        <JAction label="Close page" onPress={onClose} />
        {onDelete && (
          <JAction label="Delete page" secondary onPress={onDelete} />
        )}
      </ScrollView>
    </JournalModal>
  );
}
