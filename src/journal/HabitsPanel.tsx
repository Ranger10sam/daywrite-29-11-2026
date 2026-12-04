import { KeyboardScroll } from "./inputUI";
import { invokeAuthenticated } from "../services/api";
import { HabitEnhancementSchema } from "./model";
import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { uuid } from "../core/engine";
import { notificationService } from "../services/notifications";
import { FeedbackToast } from "./FeedbackToast";
import {
  completionId,
  habitCompletion,
  habitDefinitions,
  habitWeek,
  HabitDraftSchema,
  isPaused,
  scheduledOn,
  weekStart,
  type Habit,
  type HabitDraft,
} from "./habits";
import {
  HabitChoice,
  HabitDate,
  HabitFields,
  habitWeekdays,
} from "./HabitFields";
import { shiftDay } from "./metrics";
import type { Entry } from "./model";
import { useJournal } from "./store";
import {
  JAction,
  JListText,
  JournalModal,
  journalStyles as s,
  useJournalColors,
} from "./ui";

export function JournalLens({
  value,
  onChange,
}: {
  value: "moods" | "habits";
  onChange: (value: "moods" | "habits") => void;
}) {
  const c = useJournalColors();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        backgroundColor: c.surface,
        padding: 4,
        borderRadius: 20,
        gap: 4,
      }}
    >
      {(["moods", "habits"] as const).map((item) => (
        <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === item }}
          onPress={() => onChange(item)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            minHeight: 42,
            backgroundColor: value === item ? c.soft : c.surface,
            borderRadius: 16,
          }}
        >
          <JListText
            style={{
              fontFamily: "Nunito_700Bold",
              color: value === item ? c.ink : c.muted,
            }}
          >
            {item === "moods" ? "Moods" : "Habits"}
          </JListText>
        </Pressable>
      ))}
    </View>
  );
}

export function HabitsPanel({
  owner,
  today,
  date = today,
  mode = "today",
  onLog,
  onEntry,
  creationText,
  sourceEntryId,
  proposedSchedule,
  onEditClose,
}: {
  owner: string;
  today: string;
  date?: string;
  mode?: "today" | "history" | "insights";
  onLog?: (habit: Habit) => void;
  onEntry?: (entry: Entry) => void;
  creationText?: string;
  sourceEntryId?: string;
  proposedSchedule?: { habitId: string; weekdays: number[] };
  onEditClose?: () => void;
}) {
  const c = useJournalColors();
  const entries = useJournal((state) => state.entries);
  const records = useJournal((state) => state.habitRecords);
  const ready = useJournal((state) => state.owner === owner);
  const reminderError = useJournal((state) => state.reminderError);
  const definitions = useMemo(
    () => habitDefinitions(entries, records, owner),
    [entries, records, owner],
  );
  const [panel, setPanel] = useState<
    "all" | "edit" | "pause" | "dismiss" | null
  >(creationText !== undefined ? "edit" : null);
  const [returnToAll, setReturnToAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [draft, setDraft] = useState<HabitDraft | undefined>(() =>
    creationText === undefined
      ? undefined
      : {
          title: "",
          cue: "",
          kind: "habit",
          date: today,
          time: "19:00",
          notify: false,
          active: true,
        },
  );
  const [resume, setResume] = useState(shiftDay(today, 1));
  const [pauseType, setPauseType] = useState<"date" | "forever">("date");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState("");
  const selected = definitions.find(
    (habit) => habit.id === (proposedSchedule?.habitId || selectedId),
  );
  const activePanel = panel ?? (proposedSchedule && selected ? "edit" : null);
  const editedSpace =
    draft ??
    (selected && proposedSchedule
      ? { ...selected.space, weekdays: proposedSchedule.weekdays }
      : selected?.space);
  const run = async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "This habit could not be updated.",
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const close = (back = false) => {
    setPanel(back && returnToAll ? "all" : null);
    setReturnToAll(false);
    setSelectedId(undefined);
    setDraft(undefined);
    setError("");
    onEditClose?.();
  };
  const edit = (habit?: Habit) => {
    setError("");
    setSelectedId(habit?.id);
    setReturnToAll(panel === "all");
    setDraft(
      habit
        ? { ...habit.space }
        : {
            title: "",
            cue: "",
            kind: "habit",
            date: today,
            time: "19:00",
            notify: false,
            active: true,
          },
    );
    setPanel("edit");
  };
  const save = async () => {
    const parsed = HabitDraftSchema.safeParse(editedSpace);
    if (!parsed.success)
      throw new Error(
        "Add an action and check the selected days, date, and reminder time.",
      );
    const space = parsed.data;
    if (
      space.kind === "once" &&
      space.date < today &&
      space.date !== selected?.space.date
    )
      throw new Error("Choose today or a future date.");
    if (
      space.kind === "once" &&
      space.notify &&
      Date.parse(space.date + "T" + space.time) <= Date.now()
    )
      throw new Error("Choose a future time or turn off the reminder.");
    if (
      space.notify &&
      !selected?.space.notify &&
      !(await notificationService.requestPermission())
    )
      throw new Error("Allow device notifications or turn off the reminder.");
    const scheduleChanged =
      JSON.stringify(selected?.space.weekdays) !==
      JSON.stringify(space.weekdays);
    const schedules = selected?.schedules ?? [];
    await useJournal.getState().saveHabitRecord({
      id: selected?.id ?? uuid(),
      ownerId: owner,
      kind: "definition",
      sourceEntryId: selected?.sourceEntryId ?? sourceEntryId,
      date: selected?.date ?? space.date,
      space,
      pauses: selected?.pauses ?? [],
      archivedOn: selected?.archivedOn,
      schedules:
        selected && space.kind === "habit" && scheduleChanged
          ? [
              ...(!schedules.length && selected.date < today
                ? [{ from: selected.date, weekdays: selected.space.weekdays }]
                : []),
              ...schedules.filter((item) => item.from < today),
              { from: today, weekdays: space.weekdays },
            ]
          : schedules,
    });
    close(true);
  };
  const mark = (habit: Habit, done: boolean) =>
    void run(() =>
      useJournal.getState().saveHabitRecord({
        kind: "completion",
        id: completionId(habit, date),
        ownerId: owner,
        habitId: habit.id,
        date,
        done,
        updatedAt: new Date().toISOString(),
      }),
    );
  const pause = (habit: Habit) => {
    setSelectedId(habit.id);
    setPauseType("date");
    setResume(shiftDay(today, 1));
    setReturnToAll(panel === "all");
    setPanel("pause");
  };
  const changePause = (habit: Habit, next: boolean) =>
    void run(async () => {
      if (
        next &&
        pauseType === "date" &&
        (!HabitDraftSchema.shape.date.safeParse(resume).success ||
          resume <= today)
      )
        throw new Error("Choose a resume date after today.");
      const pauses = habit.pauses.flatMap((item) =>
        item.from <= today && (!item.until || item.until > today)
          ? item.from < today
            ? [{ ...item, until: today }]
            : []
          : [item],
      );
      if (next)
        pauses.push({
          from: today,
          until: pauseType === "date" ? resume : undefined,
        });
      await useJournal.getState().saveHabitRecord({
        ...habit,
        pauses,
        space: { ...habit.space, active: true },
      });
      if (panel === "pause") close(true);
    });
  const visible = definitions.filter(
    (habit) => !habit.archivedOn || habit.archivedOn > today,
  );
  const due = definitions
    .filter((habit) => {
      if (mode === "today" && habit.space.kind === "once") {
        const status = habitCompletion(habit, entries, records, date);
        return (
          (!habit.archivedOn || habit.archivedOn > date) &&
          !isPaused(habit, date) &&
          habit.space.date <= date &&
          (!status.done || status.date === date)
        );
      }
      if (mode === "history")
        return (
          habitCompletion(habit, entries, records, date).date === date ||
          scheduledOn(habit, date)
        );
      return scheduledOn(habit, date);
    })
    .sort(
      (a, b) =>
        Number(habitCompletion(a, entries, records, date).done) -
        Number(habitCompletion(b, entries, records, date).done),
    );
  const row = (habit: Habit, manage = false) => {
    const { space } = habit;
    const status = habitCompletion(habit, entries, records, date);
    const source =
      status.linked[0] ??
      entries.find(
        (page) => page.id === habit.sourceEntryId && page.ownerId === owner,
      );
    const paused = isPaused(habit, today);
    const recurring = space.kind === "habit";
    const late = !recurring && space.date < today && !status.done;
    const schedule = recurring
      ? space.weekdays
        ? habitWeekdays
            .filter(([day]) => space.weekdays!.includes(day))
            .map(([, title]) => title)
            .join(" · ")
        : "Daily"
      : late
        ? "Overdue · " + space.date
        : "Once · " + space.date;
    return (
      <View
        key={habit.id}
        style={{
          gap: 9,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderColor: c.line,
        }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 14,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: status.done ? "#CFE9D7" : "#F9DFCA",
            }}
          >
            <JListText style={{ color: "#453D44" }}>
              {status.done ? "✓" : recurring ? "↻" : "◇"}
            </JListText>
          </View>
          <View style={{ flex: 1 }}>
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              {space.title}
            </JListText>
            <JListText style={{ color: c.muted, fontSize: 12 }}>
              {paused && manage ? "Paused · " : ""}
              {schedule}
              {space.target ? " · " + space.target : ""}
              {space.notify ? " · " + space.time : ""}
            </JListText>
          </View>
          {manage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"Edit " + space.title}
              style={{ padding: 8 }}
              onPress={() => edit(habit)}
            >
              <JListText style={{ color: c.lavender }}>
                {" "}
                {late ? "Reschedule" : "Edit"}{" "}
              </JListText>
            </Pressable>
          ) : mode === "today" ? (
            <HabitChoice
              label={status.done ? "✓ Done · undo" : "Done"}
              selected={status.done}
              onPress={() => !busy && mark(habit, !status.done)}
            />
          ) : (
            <JListText style={{ color: c.muted, fontSize: 12 }}>
              {status.done ? "Done" : "Planned"}
            </JListText>
          )}
        </View>
        {!!space.cue && (
          <JListText style={{ color: c.muted }}>{space.cue}</JListText>
        )}
        {!manage && (source || (mode === "today" && !status.done && onLog)) && (
          <Pressable
            accessibilityRole="button"
            style={{ alignSelf: "flex-start", paddingVertical: 6 }}
            onPress={() => (source ? onEntry?.(source) : onLog?.(habit))}
          >
            <JListText style={{ color: c.lavender }}>
              {source ? "View linked mood log" : "Log a moment"}
            </JListText>
          </Pressable>
        )}
        {!manage && mode === "today" && late && (
          <View style={{ flexDirection: "row", gap: 18 }}>
            <Pressable accessibilityRole="button" onPress={() => edit(habit)}>
              <JListText style={{ color: c.lavender }}>Reschedule</JListText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSelectedId(habit.id);
                setPanel("dismiss");
              }}
            >
              <JListText style={{ color: c.muted }}>Dismiss</JListText>
            </Pressable>
          </View>
        )}
        {manage && (
          <View style={{ flexDirection: "row", gap: 18 }}>
            {recurring && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  paused ? changePause(habit, false) : pause(habit)
                }
              >
                <JListText style={{ color: c.lavender }}>
                  {paused ? "Resume" : "Pause"}
                </JListText>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSelectedId(habit.id);
                setReturnToAll(true);
                setPanel("dismiss");
              }}
            >
              <JListText style={{ color: c.muted }}>
                {recurring ? "Archive" : "Dismiss"}
              </JListText>
            </Pressable>
          </View>
        )}
      </View>
    );
  };
  if (!ready) return null;
  return (
    <View style={{ gap: 12 }}>
      {creationText === undefined && (
        <>
          {mode === "today" && due.length > 0 && (
            <View
              style={{
                padding: 18,
                gap: 8,
                borderRadius: 24,
                backgroundColor: c.soft,
              }}
            >
              <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                Your daily routine
              </JListText>
              <JListText>
                {
                  due.filter(
                    (h) => habitCompletion(h, entries, records, today).done,
                  ).length
                }{" "}
                of {due.length} actions kept today
              </JListText>
              <View style={{ flexDirection: "row", gap: 4 }}>
                {due.slice(0, 20).map((h) => (
                  <View
                    key={h.id}
                    style={{
                      flex: 1,
                      height: 7,
                      borderRadius: 5,
                      backgroundColor: habitCompletion(
                        h,
                        entries,
                        records,
                        today,
                      ).done
                        ? c.lavender
                        : c.surface,
                    }}
                  />
                ))}
              </View>
            </View>
          )}
          {mode === "insights" ? (
            <>
              <JListText style={s.heading}>Habits this week</JListText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 10 }}
              >
                {visible
                  .filter((h) => h.space.kind === "habit")
                  .map((habit, index) => {
                    const week = habitWeek(
                      habit,
                      entries,
                      records,
                      weekStart(today),
                      today,
                    );
                    const total = week.filter((d) => d.planned).length;
                    const done = week.filter((d) => d.done).length;
                    const percent = total
                      ? Math.round((100 * done) / total)
                      : 0;
                    return (
                      <View key={habit.id} style={{ width: 78, gap: 5 }}>
                        <View
                          style={{
                            height: 105,
                            backgroundColor: c.soft,
                            borderRadius: 26,
                            overflow: "hidden",
                            justifyContent: "flex-end",
                          }}
                        >
                          <View
                            style={{
                              height: (percent + "%") as `${number}%`,
                              backgroundColor: [
                                "#BA9372",
                                "#96A666",
                                "#B59ACD",
                                "#DC997A",
                              ][index % 4],
                            }}
                          />
                        </View>
                        <JListText>{percent}%</JListText>
                        <JListText numberOfLines={2} style={{ fontSize: 12 }}>
                          {habit.space.title}
                        </JListText>
                      </View>
                    );
                  })}
              </ScrollView>
              {definitions
                .filter(
                  (habit) =>
                    habit.space.kind === "habit" &&
                    (!habit.archivedOn || habit.archivedOn > weekStart(today)),
                )
                .map((habit) => {
                  const week = habitWeek(
                    habit,
                    entries,
                    records,
                    weekStart(today),
                    today,
                  );
                  return (
                    <View
                      key={habit.id}
                      style={{
                        borderBottomWidth: 1,
                        borderColor: c.line,
                        paddingBottom: 14,
                        gap: 8,
                      }}
                    >
                      <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                        {habit.space.title}
                      </JListText>
                      <JListText style={{ color: c.muted }}>
                        {week.filter((item) => item.done).length} of{" "}
                        {week.filter((item) => item.planned).length} planned
                        days
                      </JListText>
                      <View style={{ flexDirection: "row", gap: 5 }}>
                        {week.map((item, index) => (
                          <View
                            key={item.date}
                            accessible
                            accessibilityLabel={
                              habitWeekdays[index]![1] +
                              ": " +
                              (item.done
                                ? "done"
                                : item.paused
                                  ? "paused"
                                  : item.planned
                                    ? "planned"
                                    : "unscheduled")
                            }
                            style={{
                              flex: 1,
                              borderRadius: 12,
                              backgroundColor: item.done ? c.soft : c.surface,
                              paddingVertical: 8,
                              alignItems: "center",
                            }}
                          >
                            <JListText
                              style={{
                                fontSize: 11,
                                color: item.done ? c.ink : c.muted,
                              }}
                            >
                              {habitWeekdays[index]![1]}
                            </JListText>
                            <JListText>
                              {item.done
                                ? "✓"
                                : item.paused
                                  ? "Ⅱ"
                                  : item.planned
                                    ? "○"
                                    : "·"}
                            </JListText>
                          </View>
                        ))}
                      </View>
                    </View>
                  );
                })}
              {!visible.some((habit) => habit.space.kind === "habit") && (
                <JListText style={{ color: c.muted }}>
                  Your weekly progress will appear here after you add a habit.
                </JListText>
              )}
            </>
          ) : (
            <>
              <JListText style={s.heading}>
                {mode === "today" ? "Today’s habits" : "Habits for this day"}
              </JListText>
              {(mode === "today" ? due.slice(0, 3) : due).map((habit) =>
                row(habit),
              )}
              {!due.length && (
                <JListText style={{ color: c.muted }}>
                  {mode === "history"
                    ? "No habits planned or logged for this day."
                    : visible.length
                      ? "Nothing is due today."
                      : "Add a habit to start your routine."}
                </JListText>
              )}
            </>
          )}
          {mode !== "history" && (
            <View style={s.pair}>
              <View style={s.half}>
                <JAction label="Add a habit" onPress={() => edit()} />
              </View>
              <View style={s.half}>
                <JAction
                  secondary
                  label="My habits"
                  onPress={() => setPanel("all")}
                />
              </View>
            </View>
          )}
        </>
      )}
      {!!activePanel && (
        <JournalModal
          keyboardFocus
          busy={busy}
          onBack={() => close(true)}
          onClose={() => close()}
          title={
            activePanel === "all"
              ? "My habits"
              : activePanel === "pause"
                ? "Take a break"
                : activePanel === "dismiss"
                  ? "Put this aside"
                  : selected
                    ? "Edit habit or reminder"
                    : "Create a habit"
          }
        >
          <KeyboardScroll
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 22, gap: 16 }}
          >
            {activePanel === "all" && (
              <>
                {visible.map((habit) => row(habit, true))}
                {!visible.length && (
                  <JListText style={{ color: c.muted }}>
                    Start with something small that matters to you.
                  </JListText>
                )}
                <JAction label="Add a habit" onPress={() => edit()} />
              </>
            )}
            {activePanel === "edit" && editedSpace && (
              <>
                <View
                  style={{
                    backgroundColor: c.soft,
                    borderRadius: 24,
                    padding: 18,
                    gap: 8,
                  }}
                >
                  <JListText style={{ fontSize: 28 }}>🗓️</JListText>
                  <JListText style={s.heading}>
                    {editedSpace.title || "A new routine"}
                  </JListText>
                  <JListText style={{ color: c.muted }}>
                    {creationText
                      ? "Enhancing shares this saved mood with AI. Review the suggested habit before saving."
                      : "Give your action a name, then refine it yourself or with AI."}
                  </JListText>
                  <JAction
                    secondary
                    label={busy ? "Working…" : "Enhance with AI"}
                    disabled={
                      busy || !(creationText || editedSpace.title.trim())
                    }
                    onPress={() =>
                      void run(async () => {
                        const next = await invokeAuthenticated(
                          "interpret-journal",
                          {
                            mode: "enhance-habit",
                            text: creationText || editedSpace.title,
                            title: editedSpace.title,
                            cue: editedSpace.cue,
                          },
                          HabitEnhancementSchema,
                          owner,
                        );
                        if (!next.relevant)
                          throw new Error(
                            "No clear habit emerged. You can still create one manually.",
                          );
                        setDraft({
                          ...editedSpace,
                          title: next.title,
                          cue: next.cue,
                          weekdays:
                            editedSpace.kind === "habit"
                              ? (next.weekdays ?? editedSpace.weekdays)
                              : undefined,
                        });
                      })
                    }
                  />
                </View>
                <View pointerEvents={busy ? "none" : "auto"}>
                  <HabitFields
                    lockKind={!!selected}
                    value={editedSpace}
                    onChange={setDraft}
                    today={today}
                  />
                </View>
                <JAction
                  label={
                    busy
                      ? "Saving…"
                      : editedSpace.kind === "habit"
                        ? "Save habit"
                        : "Save reminder"
                  }
                  disabled={busy}
                  onPress={() => void run(save)}
                />
              </>
            )}
            {activePanel === "pause" && selected && (
              <>
                <JListText>
                  Reminders and planned days stop during your break.
                </JListText>
                <View style={s.pair}>
                  <View style={s.half}>
                    <HabitChoice
                      label="Pause until…"
                      selected={pauseType === "date"}
                      onPress={() => setPauseType("date")}
                    />
                  </View>
                  <View style={s.half}>
                    <HabitChoice
                      label="Indefinitely"
                      selected={pauseType === "forever"}
                      onPress={() => setPauseType("forever")}
                    />
                  </View>
                </View>
                {pauseType === "date" && (
                  <HabitDate
                    label="Resume on"
                    today={shiftDay(today, 1)}
                    value={resume}
                    onChange={setResume}
                  />
                )}
                <JAction
                  label="Pause habit"
                  disabled={busy}
                  onPress={() => changePause(selected, true)}
                />
              </>
            )}
            {activePanel === "dismiss" && selected && (
              <>
                <JListText>{selected.space.title}</JListText>
                <JListText style={{ color: c.muted }}>
                  Past activity stays in your history.
                </JListText>
                <JAction
                  label={
                    selected.space.kind === "once"
                      ? "Dismiss action"
                      : "Archive habit"
                  }
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await useJournal
                        .getState()
                        .saveHabitRecord({ ...selected, archivedOn: today });
                      close(true);
                    })
                  }
                />
              </>
            )}
          </KeyboardScroll>
        </JournalModal>
      )}
      <FeedbackToast message={error || reminderError} />
    </View>
  );
}
