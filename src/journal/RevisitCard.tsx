import { ScrollView, View } from "react-native";
import { useJournal } from "./store";
import {
  JAction,
  JListText,
  MoodFace,
  useJournalColors,
  journalStyles as s,
} from "./ui";
import type { Entry } from "./model";

export function RevisitCard({
  revisit,
  owner,
  onOpen,
  onHide,
}: {
  revisit: { text: string; entryIds: string[] };
  owner: string;
  onOpen: (id: string) => void;
  onHide: () => void;
}) {
  const c = useJournalColors();
  const entries = useJournal((state) => state.entries);
  const pages = entries.filter(
    (entry) => entry.ownerId === owner && revisit.entryIds.includes(entry.id),
  );
  if (!pages.length) return null;
  return (
    <View
      style={{
        padding: 18,
        borderRadius: 22,
        backgroundColor: c.soft,
        gap: 10,
      }}
    >
      <JListText style={{ fontFamily: "Nunito_700Bold" }}>
        A thread worth revisiting
      </JListText>
      <JListText>{revisit.text}</JListText>
      {pages.map((page) => (
        <JAction
          key={page.id}
          secondary
          label={page.date + " · " + page.title}
          onPress={() => onOpen(page.id)}
        />
      ))}
      <JAction secondary label="Hide this suggestion" onPress={onHide} />
    </View>
  );
}

// Source pages open in the current modal so Back returns to the review.
export function RevisitSource({ entry }: { entry: Entry }) {
  const c = useJournalColors();
  return (
    <ScrollView contentContainerStyle={{ padding: 22, gap: 16 }}>
      <JListText style={{ color: c.muted }}>{entry.date}</JListText>
      <JListText style={s.heading}>{entry.title}</JListText>
      {!!entry.mood && <MoodFace mood={entry.mood} />}
      <JListText>{entry.text}</JListText>
      {!!entry.tags?.length && (
        <JListText style={{ color: c.muted }}>
          {entry.tags.join(" · ")}
        </JListText>
      )}
    </ScrollView>
  );
}
