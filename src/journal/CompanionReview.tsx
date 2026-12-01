import { useState } from "react";
import { View, TextInput, Switch } from "react-native";
import type { Space, CompanionResponse } from "./companionModel";
import { useJournal } from "./store";
import { JAction, JListText, journalStyles as s, useJournalColors } from "./ui";
import { localDate } from "../core/schedule";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { RevisitCard } from "./RevisitCard";

// Review only: no persistence, notifications or AI follow-up happens in this component.
export function CompanionReview({
  result,
  owner,
  space,
  onSpace,
  completedIds,
  onCompleted,
  disabled,
  onJustLog,
}: {
  result: CompanionResponse;
  owner: string;
  date: string;
  space: Space | null;
  onSpace: (s: Space | null) => void;
  completedIds: string[];
  onCompleted: (ids: string[]) => void;
  disabled: boolean;
  onJustLog: () => void;
}) {
  const c = useJournalColors();
  const timezone = useDaywriteStore((s) => s.data.preferences.timezone);
  const today = localDate(new Date(), timezone);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextReminderDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  const entries = useJournal((s) => s.entries);
  const [choosing, setChoosing] = useState(false);
  return (
    <View style={{ gap: 16 }}>
      {result.matches.map((match) => (
        <View key={match.id} style={{ gap: 8 }}>
          <JListText style={s.heading}>A little space, kept.</JListText>
          <JListText>
            {
              entries.find((e) => e.id === match.id && e.ownerId === owner)
                ?.space?.title
            }
          </JListText>
          <JListText style={{ color: c.muted }}>“{match.evidence}”</JListText>
          <JAction
            disabled={disabled}
            secondary
            label={
              completedIds.includes(match.id)
                ? "✓ Mark complete when saved"
                : "Leave unmarked"
            }
            onPress={() =>
              onCompleted(
                completedIds.includes(match.id)
                  ? completedIds.filter((id) => id !== match.id)
                  : [...completedIds, match.id],
              )
            }
          />
        </View>
      ))}
      {!!result.suggestion && (
        <View
          style={{
            backgroundColor: c.soft,
            padding: 18,
            borderRadius: 22,
            gap: 12,
          }}
        >
          <JListText style={s.heading}>Make a little space.</JListText>
          <JListText>{result.suggestion.title}</JListText>
          <JListText style={{ color: c.muted }}>
            {result.suggestion.reason}
          </JListText>
          {!choosing && !space ? (
            <View style={s.pair}>
              <View style={s.half}>
                <JAction
                  label="Make space"
                  disabled={disabled}
                  onPress={() => setChoosing(true)}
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
          ) : (
            <>
              <JListText>How would you like to make space?</JListText>
              <View style={s.pair}>
                {(["habit", "once"] as const).map((kind) => (
                  <View key={kind} style={s.half}>
                    <JAction
                      label={kind === "habit" ? "Daily habit" : "Just once"}
                      secondary={space?.kind !== kind}
                      disabled={disabled}
                      onPress={() =>
                        onSpace({
                          title: result.suggestion!.title,
                          cue: result.suggestion!.cue,
                          kind,
                          date: kind === "habit" ? today : nextReminderDate,
                          time: "19:00",
                          notify: false,
                          active: true,
                        })
                      }
                    />
                  </View>
                ))}
              </View>
              {space && (
                <>
                  <JListText style={{ color: c.muted }}>
                    Small is enough. Adjust this before saving.
                  </JListText>
                  {(
                    [
                      ["title", "Activity"],
                      ["cue", "A gentle cue"],
                      ["date", "Start date · YYYY-MM-DD"],
                      ["time", "Time on this device · HH:mm"],
                    ] as const
                  )
                    .filter(([key]) => key !== "date" || space.kind === "once")
                    .map(([key, label]) => (
                      <View key={key} style={{ gap: 5 }}>
                        <JListText>{label}</JListText>
                        <TextInput
                          editable={!disabled}
                          accessibilityLabel={label}
                          value={space[key]}
                          onChangeText={(value) =>
                            onSpace({ ...space, [key]: value })
                          }
                          style={[
                            s.input,
                            {
                              color: c.ink,
                              borderBottomColor: c.line,
                              borderBottomWidth: 1,
                            },
                          ]}
                        />
                      </View>
                    ))}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <JListText>Notify me</JListText>
                    <Switch
                      accessibilityLabel="Notify me"
                      disabled={disabled}
                      value={space.notify}
                      onValueChange={(notify) => onSpace({ ...space, notify })}
                    />
                  </View>
                </>
              )}
              <JAction
                label="Skip this suggestion"
                secondary
                disabled={disabled}
                onPress={() => {
                  onSpace(null);
                  setChoosing(false);
                }}
              />
            </>
          )}
        </View>
      )}
      {result.revisit && <RevisitCard revisit={result.revisit} owner={owner} />}
    </View>
  );
}
