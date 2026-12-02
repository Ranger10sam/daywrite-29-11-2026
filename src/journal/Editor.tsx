import { FeedbackToast } from "./FeedbackToast";
import { ZodError } from "zod";
import { useEffect, useRef, useState } from "react";
import { AppState, View, ScrollView, TextInput } from "react-native";
import { uuid } from "../core/engine";
import { startVoice, cancelVoice, stopVoice } from "../services/voice";
import { usePersistentDraft } from "../hooks/usePersistentDraft";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { reflect } from "./service";
import { companionContext, groundedCompanion } from "./companion";
import type { Space, CompanionResponse } from "./companionModel";
import { CompanionReview } from "./CompanionReview";
import {
  privateReflection,
  ReflectionSchema,
  type Entry,
  type Reflection,
} from "./model";
import { useJournal } from "./store";
import {
  JListText,
  JAction,
  MoodPicker,
  useJournalColors,
  journalStyles as s,
  JournalModal,
  JournalTransition,
} from "./ui";
import { VoiceButton } from "./VoiceButton";
import { TagPicker } from "./TagPicker";
import { normalizeTags } from "./tags";
import { habitsForDate } from "./habits";
import { RevisitSource } from "./RevisitCard";
import { useToast } from "../components/Toast";
export function JournalEditor({
  owner,
  date,
  mood,
  onClose,
  starter,
  prompt,
  habitId,
}: {
  owner: string;
  date: string;
  mood: Entry["mood"];
  onClose: () => void;
  starter?: string;
  prompt?: string;
  habitId?: string;
}) {
  const [entryId] = useState(() => uuid());
  const c = useJournalColors();
  const toast = useToast();
  const preferences = useDaywriteStore((state) => state.data.preferences);
  const entries = useJournal((s) => s.entries);
  const habitRecords = useJournal((s) => s.habitRecords);
  const linkedHabit =
    habitId &&
    habitsForDate(entries, habitRecords, owner, date).find(
      (item) => item.id === habitId && !item.done,
    );
  const existingTags = [
    ...new Set(
      entries
        .filter((e) => e.ownerId === owner)
        .flatMap((e) => normalizeTags(e.tags || [])),
    ),
  ].sort();
  const [draft, setDraft, clearDraft, draftError] = usePersistentDraft<{
    text: string;
    tags?: string[];
  }>(
    `journal-composer:${owner}`,
    { text: "" },
    (v): v is { text: string } =>
      !!v &&
      typeof v === "object" &&
      "text" in v &&
      typeof v.text === "string" &&
      (!("tags" in v) ||
        (Array.isArray(v.tags) && v.tags.every((t) => typeof t === "string"))),
  );
  const [feeling, setFeeling] = useState(mood);
  const [review, setReview] = useState<Reflection | null>(null);
  const [companion, setCompanion] = useState<CompanionResponse | null>(null);
  const [sourcePageId, setSourcePageId] = useState<string>();
  const sourcePage = entries.find(
    (item) => item.id === sourcePageId && item.ownerId === owner,
  );
  const [space, setSpace] = useState<Space | null>(null);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [source, setSource] = useState<Entry["source"]>("manual");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const [moodCheck, setMoodCheck] = useState<string | null>(null);
  const [grace, setGrace] = useState<number>();
  const alive = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") void cancelVoice();
    });
    return () => {
      listener.remove();
      alive.current = false;
      void cancelVoice();
    };
  }, []);
  const task = async (fn: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof ZodError
            ? "A section is incomplete or too long. Please check your title and lists."
            : e instanceof Error
              ? e.message
              : "This reflection could not be saved. Your words are still here.",
        );
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const speak = async () => {
    if (listening) {
      await stopVoice();
      return;
    }
    setListening(true);
    const prefix = draft.text;
    try {
      const text = await startVoice((update) => {
        if (!alive.current) return;
        if (update.text !== undefined)
          setDraft((v) => ({
            ...v,
            text: [prefix, update.text].filter(Boolean).join(" "),
          }));
        setGrace(update.remaining);
      });
      if (alive.current)
        setDraft((v) => ({
          ...v,
          text: [prefix, text].filter(Boolean).join(" "),
        }));
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Voice is unavailable. You can keep writing.",
        );
    } finally {
      if (alive.current) {
        setListening(false);
        setGrace(undefined);
      }
    }
  };
  const saveReview = async (acceptedSpace = space) => {
    if (!review) return;
    const valid = ReflectionSchema.parse({
      ...review,
      emotions: review.emotions.filter(Boolean),
      events: review.events.filter(Boolean),
      learnings: review.learnings.filter(Boolean),
    });
    await useJournal.getState().save({
      ...valid,
      id: entryId,
      ownerId: owner,
      date,
      createdAt: new Date().toISOString(),
      text: draft.text,
      source,
      tags: normalizeTags(draft.tags || []),
      ...(acceptedSpace ? { space: acceptedSpace } : {}),
      completedSpaceIds: completedIds.slice(0, 5),
      ...(companion?.revisit ? { revisit: companion.revisit } : {}),
    });
    await clearDraft().catch(() => {});
    onClose();
    if (acceptedSpace)
      toast(
        acceptedSpace.kind === "habit"
          ? "Habit saved to Today → Habits."
          : "One-time action saved.",
      );
  };
  const inputStyle = [s.input, { color: c.ink }];
  return (
    <JournalModal
      keyboardFocus
      title={
        sourcePage
          ? "An earlier page"
          : review
            ? "Make it yours"
            : "A page for your day"
      }
      onBack={() =>
        sourcePage
          ? setSourcePageId(undefined)
          : review
            ? setReview(null)
            : onClose()
      }
      busy={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {sourcePage ? (
        <RevisitSource entry={sourcePage} />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 22, gap: 20 }}
        >
          <JListText style={{ color: c.muted, fontSize: 12 }}>
            {date} · {preferences.timezone} · YOUR JOURNAL
          </JListText>
          <JournalTransition changeKey={review ? "review" : "writing"}>
            {!review ? (
              <>
                <JListText style={s.heading}>
                  {starter ? "A place to begin." : "Let the day unfold."}
                </JListText>
                {!!starter && (
                  <JListText style={{ color: c.lavender }}>{starter}</JListText>
                )}
                <JListText style={{ color: c.muted }}>
                  {prompt ||
                    "What happened? What stayed with you? There’s no right way to begin."}
                </JListText>
                <MoodPicker value={feeling} onChange={setFeeling} />
                <TextInput
                  accessibilityLabel="Your journal entry"
                  multiline
                  placeholder={starter || "Today, I noticed…"}
                  placeholderTextColor={c.muted}
                  value={draft.text}
                  maxLength={8000}
                  editable={!busy && !listening}
                  onChangeText={(text) => setDraft((v) => ({ ...v, text }))}
                  style={[
                    inputStyle,
                    {
                      height: 170,
                      borderWidth: 0.5,
                      borderColor: c.line,
                      borderRadius: 18,
                      padding: 14,
                      textAlignVertical: "top",
                    },
                  ]}
                />
                {!!starter && !draft.text.trim() && (
                  <JAction
                    label="Use this starting line"
                    secondary
                    onPress={() =>
                      setDraft((v) => ({ ...v, text: starter + " " }))
                    }
                  />
                )}
                <VoiceButton
                  listening={listening}
                  grace={grace}
                  disabled={busy}
                  onPress={() => {
                    void speak();
                  }}
                />
                <JListText style={{ fontSize: 12, color: c.muted }}>
                  AI uses this entry, selected tags and recent AI-assisted
                  context; you review before saving.
                </JListText>
                <View style={s.pair}>
                  <View style={s.half}>
                    <JAction
                      label={busy ? "Reflecting…" : "Reflect with AI"}
                      disabled={busy || listening || !draft.text.trim()}
                      onPress={() => {
                        void task(async () => {
                          const result = await reflect(
                            draft.text,
                            date,
                            owner,
                            feeling,
                            useDaywriteStore.getState().data.preferences
                              .timezone,
                            normalizeTags(draft.tags || []),
                          );
                          if (
                            alive.current &&
                            useDaywriteStore.getState().data.ownerId === owner
                          ) {
                            setDraft((v) => ({
                              ...v,
                              tags: normalizeTags([
                                ...(v.tags || []),
                                ...(result.tags || []),
                              ]),
                            }));
                            setReview({
                              ...result,
                              mood: feeling || result.mood,
                            });
                            const next = groundedCompanion(
                              result.companion,
                              companionContext(
                                useJournal.getState().entries,
                                owner,
                                date,
                                useJournal.getState().habitRecords,
                              ),
                              draft.text,
                            );
                            setCompanion(next);
                            setSpace(null);
                            setCompletedIds(
                              next?.matches.map((match) => match.id) || [],
                            );
                            setSource("ai");
                            setMoodCheck(result.moodCheck);
                          }
                        });
                      }}
                    />
                  </View>
                  <View style={s.half}>
                    <JAction
                      label="Keep it private"
                      secondary
                      disabled={busy || listening || !draft.text.trim()}
                      onPress={() => {
                        setReview(privateReflection(draft.text, feeling));
                        setCompanion(null);
                        setSpace(null);
                        setCompletedIds([]);
                        setSource("manual");
                        setMoodCheck(null);
                      }}
                    />
                  </View>
                </View>
              </>
            ) : (
              <>
                <JListText style={s.heading}>
                  Your day, in your words.
                </JListText>
                <JListText style={{ color: c.muted }}>
                  These are suggestions, not labels. Change anything that
                  doesn’t feel right.
                </JListText>
                <MoodPicker
                  value={review.mood}
                  onChange={(m) => setReview({ ...review, mood: m })}
                />
                <TagPicker
                  value={normalizeTags(draft.tags || [])}
                  existing={existingTags}
                  onChange={(tags) => setDraft((v) => ({ ...v, tags }))}
                  disabled={busy}
                />
                {!!moodCheck && (
                  <View
                    style={{
                      padding: 16,
                      borderRadius: 18,
                      backgroundColor: c.soft,
                      gap: 10,
                    }}
                  >
                    <JListText>{moodCheck}</JListText>
                    <JListText style={{ color: c.muted }}>
                      Only you know how you feel. Keep your choice or adjust it
                      above.
                    </JListText>
                  </View>
                )}
                {!!review.summary && (
                  <View style={{ paddingVertical: 8, gap: 10 }}>
                    <JListText
                      style={{ fontFamily: "Nunito_700Bold", fontSize: 19 }}
                    >
                      {review.title}
                    </JListText>
                    <JListText>{review.summary}</JListText>
                  </View>
                )}
                {linkedHabit &&
                  !companion?.matches.some(
                    (match) => match.id === linkedHabit.id,
                  ) && (
                    <JAction
                      secondary
                      label={`${completedIds.includes(linkedHabit.id) ? "✓ " : ""}Mark ${linkedHabit.title} done when saved`}
                      disabled={busy}
                      onPress={() =>
                        setCompletedIds((ids) =>
                          ids.includes(linkedHabit.id)
                            ? ids.filter((id) => id !== linkedHabit.id)
                            : [linkedHabit.id, ...ids].slice(0, 5),
                        )
                      }
                    />
                  )}
                {companion && (
                  <CompanionReview
                    result={companion}
                    owner={owner}
                    space={space}
                    onSpace={setSpace}
                    completedIds={completedIds}
                    onCompleted={setCompletedIds}
                    disabled={busy}
                    onRevisit={(id) =>
                      id
                        ? setSourcePageId(id)
                        : setCompanion({ ...companion, revisit: null })
                    }
                    onJustLog={() => {
                      void task(() => saveReview(null));
                    }}
                  />
                )}
                {(
                  [
                    ["title", "A title"],
                    ["summary", "Reflection"],
                    ["emotions", "Emotions · one per line"],
                    ["events", "What happened · one per line"],
                    ["learnings", "What you learned · one per line"],
                  ] as const
                ).map(([key, label]) => (
                  <View key={key} style={{ gap: 8 }}>
                    <JListText style={{ fontSize: 12, color: c.muted }}>
                      {label}
                    </JListText>
                    <TextInput
                      accessibilityLabel={label}
                      multiline
                      value={
                        Array.isArray(review[key])
                          ? (review[key] as string[]).join("\n")
                          : (review[key] as string)
                      }
                      onChangeText={(text) =>
                        setReview({
                          ...review,
                          [key]: ["emotions", "events", "learnings"].includes(
                            key,
                          )
                            ? text.split("\n")
                            : text,
                        })
                      }
                      style={[
                        inputStyle,
                        {
                          minHeight: key === "title" ? 40 : 65,
                          borderBottomWidth: 1,
                          borderBottomColor: c.line,
                          paddingBottom: 12,
                        },
                      ]}
                    />
                  </View>
                ))}
                <View
                  style={{
                    padding: 16,
                    backgroundColor: c.surface,
                    borderRadius: 18,
                    gap: 7,
                  }}
                >
                  <JListText style={{ fontSize: 12, color: c.muted }}>
                    ORIGINAL ENTRY
                  </JListText>
                  <JListText>{draft.text}</JListText>
                </View>

                <View style={s.pair}>
                  <View style={s.half}>
                    <JAction
                      label={
                        busy
                          ? "Saving…"
                          : space
                            ? "Save & make space"
                            : completedIds.length
                              ? "Save & complete"
                              : "Save to journal"
                      }
                      disabled={busy}
                      onPress={() => {
                        void task(async () => {
                          await saveReview();
                        });
                      }}
                    />
                  </View>
                  <View style={s.half}>
                    <JAction
                      label="Back to writing"
                      secondary
                      disabled={busy}
                      onPress={() => setReview(null)}
                    />
                  </View>
                </View>
              </>
            )}
          </JournalTransition>
          <FeedbackToast message={error || draftError} />
        </ScrollView>
      )}
    </JournalModal>
  );
}
