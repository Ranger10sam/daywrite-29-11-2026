import { JournalToggle } from "./JournalToggle";
import { View } from "react-native";
import type { CompanionResponse } from "./companionModel";
import { habitDefinitions } from "./habits";
import { useJournal } from "./store";
import { JListText, journalStyles as s, useJournalColors } from "./ui";
import { RevisitCard } from "./RevisitCard";

export function CompanionReview({
  result,
  owner,
  completedIds,
  onCompleted,
  disabled,
  onRevisit,
}: {
  result: CompanionResponse;
  owner: string;
  completedIds: string[];
  onCompleted: (ids: string[]) => void;
  disabled: boolean;
  onRevisit: (id: string) => void;
}) {
  const c = useJournalColors();
  const entries = useJournal((state) => state.entries);
  const records = useJournal((state) => state.habitRecords);
  const definitions = habitDefinitions(entries, records, owner);
  return (
    <View style={{ gap: 16 }}>
      {result.matches.map((match) => {
        const habit = definitions.find((item) => item.id === match.id);
        if (!habit) return null;
        const accepted = completedIds.includes(match.id);
        return (
          <View key={habit.id} style={{ gap: 8, paddingVertical: 6 }}>
            <JListText style={s.heading}>A habit you kept</JListText>
            <JListText style={{ color: c.muted }}>“{match.evidence}”</JListText>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
            >
              <JListText style={{ flex: 1 }}>{habit.space.title}</JListText>
              <JournalToggle
                disabled={disabled || (!accepted && completedIds.length >= 5)}
                value={accepted}
                accessibilityLabel={
                  "Mark " + habit.space.title + " done on save"
                }
                onValueChange={() =>
                  onCompleted(
                    accepted
                      ? completedIds.filter((id) => id !== match.id)
                      : [...completedIds, match.id].slice(0, 5),
                  )
                }
              />
            </View>
          </View>
        );
      })}
      {result.revisit && (
        <RevisitCard
          revisit={result.revisit}
          owner={owner}
          onOpen={onRevisit}
          onHide={() => onRevisit("")}
        />
      )}
    </View>
  );
}
