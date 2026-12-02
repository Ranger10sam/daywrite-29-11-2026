import { useState } from "react";
import { useToast } from "../components/Toast";
import { TagPicker } from "./TagPicker";
import { useJournal } from "./store";
import { useJournalToday } from "./dates";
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
  const toast = useToast();
  const [editing, setEditing] = useState<{ id: string; tags: string[] } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const entries = useJournal((s) => s.entries);
  const timezone = useDaywriteStore((state) => state.data.preferences.timezone);
  const today = useJournalToday(timezone);
  if (!entry) return null;
  const current =
    entries.find((e) => e.id === entry.id && e.ownerId === entry.ownerId) ||
    entry;
  return (
    <JournalModal title="Your saved page" onClose={onClose}>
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
        <JListText style={{ fontSize: 12, color: c.muted }}>
          {entry.source === "ai" ? "AI-assisted reflection" : "Saved privately"}
          {entry.completedSpaceIds?.length
            ? ` · ${entry.completedSpaceIds.length} activities logged`
            : ""}
        </JListText>
        {entry.date === today && editing?.id === entry.id ? (
          <>
            <TagPicker
              value={editing.tags}
              existing={[
                ...new Set(
                  entries
                    .filter((e) => e.ownerId === entry.ownerId)
                    .flatMap((e) => e.tags || []),
                ),
              ]}
              onChange={(tags) => setEditing({ id: entry.id, tags })}
              disabled={busy}
            />
            <JAction
              label="Save tags"
              disabled={busy}
              onPress={() => {
                setBusy(true);
                void useJournal
                  .getState()
                  .updateTags(entry.ownerId, entry.id, editing.tags)
                  .then(() => {
                    setEditing(null);
                    toast("Tags updated");
                  })
                  .catch((error) => toast(error.message, "error"))
                  .finally(() => setBusy(false));
              }}
            />
            <JAction
              label="Cancel tag changes"
              secondary
              onPress={() => setEditing(null)}
            />
          </>
        ) : (
          <>
            <JListText>
              Tags · {current.tags?.join(" · ") || "No tags yet"}
            </JListText>
            {entry.date === today && (
              <JAction
                label="Edit tags"
                secondary
                onPress={() =>
                  setEditing({ id: entry.id, tags: current.tags || [] })
                }
              />
            )}
          </>
        )}
        {onDelete && (
          <JAction label="Delete page" secondary onPress={onDelete} />
        )}
      </ScrollView>
    </JournalModal>
  );
}
