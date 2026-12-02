import { View } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { HabitFields } from "./HabitFields";
import type { CompanionResponse } from "./companionModel";
import { habitDefinitions, type HabitDraft } from "./habits";
import { useJournalToday } from "./dates";
import { useJournal } from "./store";
import { JAction, JListText, journalStyles as s, useJournalColors } from "./ui";
import { RevisitCard } from "./RevisitCard";

export function CompanionReview({
  result,
  owner,
  space,
  onSpace,
  completedIds,
  onCompleted,
  disabled,
  onJustLog,
  onRevisit,
}: {
  result: CompanionResponse;
  owner: string;
  space: HabitDraft | null;
  onSpace: (value: HabitDraft | null) => void;
  completedIds: string[];
  onCompleted: (ids: string[]) => void;
  disabled: boolean;
  onJustLog: () => void;
  onRevisit: (id: string) => void;
}) {
  const c = useJournalColors();
  const timezone = useDaywriteStore((state) => state.data.preferences.timezone);
  const today = useJournalToday(timezone);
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
            <JAction
              secondary
              disabled={disabled}
              label={
                (accepted ? "✓ " : "") +
                "Mark “" +
                habit.space.title +
                "” done on save"
              }
              onPress={() =>
                onCompleted(
                  accepted
                    ? completedIds.filter((id) => id !== match.id)
                    : [...completedIds, match.id].slice(0, 5),
                )
              }
            />
          </View>
        );
      })}
      {result.suggestion && (
        <View
          style={{
            backgroundColor: c.soft,
            padding: 18,
            borderRadius: 22,
            gap: 12,
          }}
        >
          <JListText style={s.heading}>Make a little space</JListText>
          {!space && <JListText>{result.suggestion.title}</JListText>}
          <JListText style={{ color: c.muted }}>
            {result.suggestion.reason}
          </JListText>
          {space ? (
            <>
              <HabitFields value={space} onChange={onSpace} today={today} />
              <JAction
                secondary
                disabled={disabled}
                label="Skip this suggestion"
                onPress={() => onSpace(null)}
              />
            </>
          ) : (
            <View style={s.pair}>
              <View style={s.half}>
                <JAction
                  label="Make space"
                  disabled={disabled}
                  onPress={() =>
                    onSpace({
                      title: result.suggestion!.title,
                      cue: result.suggestion!.cue,
                      kind: "habit",
                      date: today,
                      time: "19:00",
                      notify: false,
                      active: true,
                    })
                  }
                />
              </View>
              <View style={s.half}>
                <JAction
                  label="Just log it"
                  secondary
                  disabled={disabled}
                  onPress={onJustLog}
                />
              </View>
            </View>
          )}
        </View>
      )}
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
