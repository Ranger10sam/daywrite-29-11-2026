import { useState } from "react";
import { View } from "react-native";
import { useJournal } from "./store";
import { JAction, JListText, useJournalColors } from "./ui";

// Citations expand inline: revisiting never stacks a second modal or navigates away.
export function RevisitCard({
  revisit,
  owner,
}: {
  revisit: { text: string; entryIds: string[] };
  owner: string;
}) {
  const c = useJournalColors();
  const entries = useJournal((s) => s.entries);
  const [open, setOpen] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const pages = entries.filter(
    (e) => e.ownerId === owner && revisit.entryIds.includes(e.id),
  );
  if (hidden || !pages.length) return null;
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
        <View key={page.id} style={{ gap: 8 }}>
          <JAction
            secondary
            label={`${page.date} · ${page.title}`}
            onPress={() => setOpen(open === page.id ? null : page.id)}
          />
          {open === page.id && <JListText>{page.text}</JListText>}
        </View>
      ))}
      <JAction
        secondary
        label="Not useful · hide"
        onPress={() => setHidden(true)}
      />
    </View>
  );
}
