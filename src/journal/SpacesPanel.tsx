import { useState } from "react";
import { View } from "react-native";
import { useJournal } from "./store";
import { spacesFor } from "./companion";
import { JAction, JListText, journalStyles as s, useJournalColors } from "./ui";

export function SpacesPanel({
  owner,
  today,
  onLog,
}: {
  owner: string;
  today: string;
  onLog: () => void;
}) {
  const entries = useJournal((s) => s.entries);
  const c = useJournalColors();
  const reminderError = useJournal((s) => s.reminderError);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const all = entries.filter((e) => e.ownerId === owner && e.space);
  const statuses = spacesFor(entries, owner, today);
  if (!all.length) return null;
  return (
    <View style={{ gap: 14 }}>
      <JListText style={s.heading}>A little space</JListText>
      {(expanded ? all : all.slice(0, 3)).map((entry) => {
        const space = entry.space!;
        const done = statuses.find((s) => s.id === entry.id)?.done;
        return (
          <View
            key={entry.id}
            style={{
              gap: 8,
              borderBottomWidth: 1,
              borderBottomColor: c.line,
              paddingBottom: 14,
            }}
          >
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              {space.title}
            </JListText>
            <JListText style={{ color: c.muted }}>
              {!space.active
                ? "Paused"
                : done
                  ? space.kind === "habit"
                    ? "Logged today"
                    : "Completed"
                  : space.kind === "habit"
                    ? "Daily habit"
                    : `Once · ${space.date}`}{" "}
              · {space.time}
            </JListText>
            {!!space.cue && <JListText>{space.cue}</JListText>}
            <View style={s.pair}>
              <View style={s.half}>
                <JAction
                  label="Log a moment"
                  secondary
                  disabled={!!done || !space.active || space.date > today}
                  onPress={onLog}
                />
              </View>
              <View style={s.half}>
                <JAction
                  label={space.active ? "Pause" : "Resume"}
                  secondary
                  onPress={() => {
                    void useJournal
                      .getState()
                      .setSpaceActive(owner, entry.id, !space.active)
                      .catch(() =>
                        setError(
                          "This activity could not be updated. Try again.",
                        ),
                      );
                  }}
                />
              </View>
            </View>
          </View>
        );
      })}
      {all.length > 3 && (
        <JAction
          secondary
          label={expanded ? "Show fewer" : "All activities"}
          onPress={() => setExpanded(!expanded)}
        />
      )}
      {!!reminderError && (
        <JListText accessibilityRole="alert">{reminderError}</JListText>
      )}
      {!!error && <JListText accessibilityRole="alert">{error}</JListText>}
    </View>
  );
}
