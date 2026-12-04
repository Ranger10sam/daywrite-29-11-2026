import { FeedbackToast } from "./FeedbackToast";
import { z, ZodError } from "zod";
import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, View, TextInput } from "react-native";
import { hasPro, uuid } from "../core/engine";
import { startVoice, cancelVoice, stopVoice } from "../services/voice";
import { usePersistentDraft } from "../hooks/usePersistentDraft";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { invokeAuthenticated } from "../services/api";
import { showPricing } from "./Pricing";
import { reflect } from "./service";
import { companionContext, groundedCompanion } from "./companion";
import type { CompanionResponse } from "./companionModel";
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
import { HabitsPanel } from "./HabitsPanel";
import { useJournalToday } from "./dates";
import { FieldHelp, KeyboardScroll } from "./inputUI";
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

  const pro = useDaywriteStore((state) => hasPro(state.entitlement));
  const preferences = useDaywriteStore((state) => state.data.preferences);
  const entries = useJournal((s) => s.entries);
  const habitRecords = useJournal((s) => s.habitRecords);
  const availableHabits = habitsForDate(
    entries,
    habitRecords,
    owner,
    date,
  ).filter((h) => !h.done);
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
  const [saved, setSaved] = useState<{ text: string; create: boolean } | null>(
    null,
  );
  const today = useJournalToday(preferences.timezone);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [source, setSource] = useState<Entry["source"]>("manual");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const [allowance, setAllowance] = useState<{ owner: string; paid: boolean; remaining: number; resets_at: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (!busy && process.env.EXPO_PUBLIC_AI_MODE === "remote") {
      void invokeAuthenticated("interpret-journal", { mode: "allowance" }, z.object({
        paid: z.boolean(), remaining: z.number().int().nonnegative(), resets_at: z.string(),
      }), owner).then((result) => { if (active) setAllowance({ ...result, owner }); }).catch(() => {});
    }
    return () => { active = false; };
  }, [owner, busy, pro, today]);
  useEffect(() => {
    if (!allowance) return;
    const delay = Date.parse(allowance.resets_at) - Date.now();
    const timer = setTimeout(() => setAllowance(null), Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [allowance]);
  const currentAllowance = allowance?.owner === owner && allowance.paid === pro ? allowance : null;
  const outOfFreeReflections = currentAllowance?.remaining === 0 && !currentAllowance.paid;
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
  const saveReview = async (privateSave = false) => {
    const content = privateSave
      ? privateReflection(draft.text, feeling)
      : review;
    if (!content) return;
    const valid = ReflectionSchema.parse({
      ...content,
      emotions: content.emotions.filter(Boolean),
      events: content.events.filter(Boolean),
      learnings: content.learnings.filter(Boolean),
    });
    await useJournal.getState().save({
      ...valid,
      id: entryId,
      ownerId: owner,
      date,
      createdAt: new Date().toISOString(),
      text: draft.text,
      source: privateSave ? "manual" : source,
      tags: normalizeTags(draft.tags || []),

      completedSpaceIds: privateSave
        ? linkedHabit
          ? [linkedHabit.id]
          : []
        : completedIds.slice(0, 5),
      ...(!privateSave && companion?.revisit
        ? { revisit: companion.revisit }
        : {}),
    });
    await clearDraft().catch(() => {});
    if (habitId || (!privateSave && completedIds.length)) {
      onClose();
      return;
    }
    setSaved({ text: draft.text, create: false });
  };
  if (saved?.create)
    return (
      <HabitsPanel
        owner={owner}
        today={today}
        creationText={saved.text}
        sourceEntryId={entryId}
        onEditClose={onClose}
      />
    );
  if (saved)
    return (
      <JournalModal title="Mood saved" onClose={onClose} busy={busy}>
        <KeyboardScroll>
          <View style={{ padding: 22, gap: 14 }}>
            {availableHabits.length > 0 && (
              <>
                <JListText style={s.heading}>
                  Did this moment complete a habit?
                </JListText>
                {availableHabits.map((h) => (
                  <JAction
                    secondary
                    key={h.id}
                    label={"Mark " + h.title + " done"}
                    disabled={busy}
                    onPress={() =>
                      void task(async () => {
                        const entry = useJournal
                          .getState()
                          .entries.find(
                            (e) => e.ownerId === owner && e.id === entryId,
                          );
                        if (!entry)
                          throw new Error("Could not find the saved moment.");
                        await useJournal
                          .getState()
                          .save({ ...entry, completedSpaceIds: [h.id] });
                        onClose();
                      })
                    }
                  />
                ))}
              </>
            )}
            {!!error && <JListText>{error}</JListText>}
            <JListText style={s.heading}>
              Create a habit from this moment?
            </JListText>
            <JListText>
              Your mood is in your journal. You can turn something you wrote
              into a small repeatable action.
            </JListText>
            <View style={s.pair}>
              <View style={s.half}>
                <JAction
                  label="Create habit"
                  onPress={() => setSaved({ ...saved, create: true })}
                />
              </View>
              <View style={s.half}>
                <JAction secondary label="Done" onPress={onClose} />
              </View>
            </View>
          </View>
        </KeyboardScroll>
      </JournalModal>
    );
  const inputStyle = [s.input, { color: c.ink }];
  return (
    <JournalModal
      keyboardFocus
      title={
        sourcePage
          ? "An earlier moment"
          : review
            ? "Review your mood"
            : "Log your mood"
      }
      onBack={
        sourcePage
          ? () => setSourcePageId(undefined)
          : review
            ? () => setReview(null)
            : undefined
      }
      busy={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {sourcePage ? (
        <RevisitSource entry={sourcePage} />
      ) : (
        <KeyboardScroll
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
                <View style={{ gap: 8 }}>
                  <FieldHelp
                    label="Pick a mood"
                    help="Choose the closest feeling. You can leave this blank."
                  />
                  <MoodPicker value={feeling} onChange={setFeeling} />
                </View>
                <View>
                  <FieldHelp
                    label="What happened?"
                    help="Write or dictate a moment you want to remember."
                  />
                  <JListText style={{ color: c.muted }}>
                    {prompt || "Start anywhere."}
                  </JListText>
                </View>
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
                  {currentAllowance ? `${currentAllowance.remaining} of ${currentAllowance.paid ? "5 reflections left today" : "3 reflections left this week"}.` : pro ? "Pro · 5 AI moment reflections per day." : "Free · 3 AI moment reflections per week with sign-in."} AI uses this moment, its tags and recent context. Private saves are unlimited.
                </JListText>
                <View style={s.pair}>
                  <View style={s.half}>
                    <JAction
                      label={busy ? "Reflecting…" : outOfFreeReflections ? "Explore Pro" : currentAllowance?.remaining === 0 ? "Renews at 00:00 UTC" : "Reflect with AI"}
                      disabled={busy || listening || (!outOfFreeReflections && (!draft.text.trim() || currentAllowance?.remaining === 0))}
                      onPress={() => {
                        if (outOfFreeReflections) { onClose(); showPricing(); return; }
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

                            setCompletedIds(
                              [
                                ...new Set([
                                  ...(linkedHabit ? [linkedHabit.id] : []),
                                  ...(next?.matches.map((match) => match.id) ||
                                    []),
                                ]),
                              ].slice(0, 5),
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
                      label={
                        linkedHabit ? "Save & mark done" : "Save privately"
                      }
                      secondary
                      disabled={busy || listening || !draft.text.trim()}
                      onPress={() => {
                        void task(() => saveReview(true));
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
                <FieldHelp
                  label="Selected mood"
                  help="You can change your mood before saving."
                />
                <MoodPicker
                  value={review.mood}
                  onChange={(m) => setReview({ ...review, mood: m })}
                />
                <FieldHelp
                  label="Journal tags"
                  help="Group similar moments so you can find them again."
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
                {availableHabits
                  .filter((h) => !companion?.matches.some((m) => m.id === h.id))
                  .map((h) => (
                    <JAction
                      secondary
                      key={h.id}
                      label={
                        (completedIds.includes(h.id) ? "✓ " : "") +
                        "Mark " +
                        h.title +
                        " done when saved"
                      }
                      disabled={
                        busy ||
                        (!completedIds.includes(h.id) &&
                          completedIds.length >= 5)
                      }
                      onPress={() =>
                        setCompletedIds((ids) =>
                          ids.includes(h.id)
                            ? ids.filter((id) => id !== h.id)
                            : [...ids, h.id],
                        )
                      }
                    />
                  ))}
                {companion && (
                  <CompanionReview
                    result={companion}
                    owner={owner}

                    completedIds={completedIds}
                    onCompleted={setCompletedIds}
                    disabled={busy}
                    onRevisit={(id) =>
                      id
                        ? setSourcePageId(id)
                        : setCompanion({ ...companion, revisit: null })
                    }
                  />
                )}
                {(
                  [
                    ["title", "A title"],
                    ["summary", "Reflection"],
                    ["emotions", "Emotions"],
                    ["events", "What happened"],
                    ["learnings", "What you learned"],
                  ] as const
                ).map(([key, label]) => (
                  <View key={key} style={{ gap: 8 }}>
                    <FieldHelp
                      label={label}
                      help={
                        {
                          title: "A short name to find this moment again.",
                          summary: "What this moment meant to you.",
                          emotions: "Add the feelings you noticed.",
                          events: "Keep the moments you want to remember.",
                          learnings: "Capture something you discovered.",
                        }[key]
                      }
                    />
                    {key === "title" || key === "summary" ? (
                      <TextInput
                        accessibilityLabel={label}
                        multiline
                        value={review[key]}
                        onChangeText={(value) =>
                          setReview({ ...review, [key]: value })
                        }
                        style={[
                          inputStyle,
                          {
                            backgroundColor: c.surface,
                            borderRadius: 14,
                            padding: 12,
                          },
                        ]}
                      />
                    ) : (
                      <View style={{ gap: 6 }}>
                        {review[key].map((item, index) => (
                          <View
                            key={index}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <TextInput
                              multiline
                              accessibilityLabel={label + " " + (index + 1)}
                              value={item}
                              style={[
                                inputStyle,
                                {
                                  flex: 1,
                                  backgroundColor: c.surface,
                                  borderRadius: 14,
                                  padding: 10,
                                },
                              ]}
                              onChangeText={(value) =>
                                setReview({
                                  ...review,
                                  [key]: review[key].map((old, i) =>
                                    i === index ? value : old,
                                  ),
                                })
                              }
                            />
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={
                                "Remove " + label + " " + (index + 1)
                              }
                              onPress={() =>
                                setReview({
                                  ...review,
                                  [key]: review[key].filter(
                                    (_, i) => i !== index,
                                  ),
                                })
                              }
                            >
                              <JListText>×</JListText>
                            </Pressable>
                          </View>
                        ))}
                        <Pressable
                          accessibilityRole="button"
                          disabled={
                            review[key].length >= (key === "events" ? 10 : 8)
                          }
                          onPress={() =>
                            setReview({
                              ...review,
                              [key]: [...review[key], ""],
                            })
                          }
                        >
                          <JListText style={{ color: c.lavender }}>
                            ＋{" "}
                            {key === "events"
                              ? "Add moment"
                              : key === "learnings"
                                ? "Add learning"
                                : "Add feeling"}
                          </JListText>
                        </Pressable>
                      </View>
                    )}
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
        </KeyboardScroll>
      )}
    </JournalModal>
  );
}
