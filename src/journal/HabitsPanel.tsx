import { HabitArt } from "./HabitArt";
import { KeyboardScroll } from "./inputUI";
import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { LinearTransition, FadeIn } from "react-native-reanimated";
import { uuid } from "../core/engine";
import { notificationService } from "../services/notifications";
import { FeedbackToast } from "./FeedbackToast";
import {
  completionId,
  habitCompletion,
  habitDefinitions,
  habitWeek,
  habitStreak,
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
  useJournalMotion,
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
  date: requestedDate = today,
  mode = "today",
  onLog,
  momentPicker,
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
  momentPicker?: { busy: boolean; onLink: (habit: Habit) => void };
  onEntry?: (entry: Entry) => void;
  creationText?: string;
  sourceEntryId?: string;
  proposedSchedule?: { habitId: string; weekdays: number[] };
  onEditClose?: () => void;
}) {
  const c = useJournalColors();
  const motion = useJournalMotion();
  const date = mode === "today" ? today : requestedDate;
  const showingToday = mode === "today" && date === today;
  const entries = useJournal((state) => state.entries);
  const records = useJournal((state) => state.habitRecords);
  const ready = useJournal((state) => state.owner === owner);
  const reminderError = useJournal((state) => state.reminderError);
  const definitions = useMemo(
    () => habitDefinitions(entries, records, owner),
    [entries, records, owner],
  );
  const [panel, setPanel] = useState<
    "all" | "edit" | "pause" | "delete" | "dismiss" | null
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
  const edit = (habit?: Habit, reminder = false) => {
    setError("");
    setSelectedId(habit?.id);
    setReturnToAll(panel === "all");
    setDraft(
      habit
        ? { ...habit.space, notify: reminder || habit.space.notify }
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
      if (showingToday && habit.space.kind === "once") {
        const status = habitCompletion(habit, entries, records, date);
        return (
          (!habit.archivedOn || habit.archivedOn > date) &&
          !isPaused(habit, date) &&
          habit.space.date <= date &&
          (!status.done || status.date === date)
        );
      }
      if (!showingToday)
        return (
          habitCompletion(habit, entries, records, date).date === date ||
          scheduledOn(habit, date)
        );
      return scheduledOn(habit, date);
    })
    .sort((a, b) =>
      (a.space.notify ? a.space.time : "99:99").localeCompare(
        b.space.notify ? b.space.time : "99:99",
      ),
    );
  const needsReminder = showingToday
    ? due.find((habit) => habit.space.kind === "habit" && !habit.space.notify)
    : undefined;
  const row = (habit: Habit, manage = false, last = false) => {
    const { space } = habit;
    const status = habitCompletion(habit, entries, records, date);
    const source =
      status.linked[0] ??
      entries.find(
        (page) => page.id === habit.sourceEntryId && page.ownerId === owner,
      );
    const missed =
      !status.done &&
      (date < today || (space.kind === "once" && space.date < today));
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
    const tint = ["#F9DFCA", "#DEEBBF", "#F1DBEE", "#D9E7F2"][
      definitions.indexOf(habit) % 4
    ];
    return (
      <Animated.View
        key={habit.id}
        entering={motion ? FadeIn.duration(160) : undefined}
        style={{ flexDirection: "row", gap: 8 }}
      >
        {!manage && !momentPicker && (
          <View style={{ width: 32, alignItems: "center" }}>
            {!last && (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 28,
                  bottom: -10,
                  width: 1,
                  backgroundColor: c.line,
                }}
              />
            )}
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={
                space.title + (status.done ? ", completed" : ", planned")
              }
              accessibilityState={{
                checked: status.done,
                disabled: !showingToday || busy,
              }}
              disabled={!showingToday || busy}
              onPress={() => mark(habit, !status.done)}
              hitSlop={8}
              style={{
                width: 28,
                height: 42,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 34,
                  height: 20,
                  paddingHorizontal: 2,
                  borderRadius: 10,
                  backgroundColor: status.done ? c.ink : c.bg,
                  borderColor: status.done ? c.ink : c.muted,
                  borderWidth: 1,
                  alignItems: status.done ? "flex-end" : "flex-start",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: status.done ? c.bg : c.muted,
                  }}
                />
              </View>
            </Pressable>
          </View>
        )}
        <View
          style={{
            flex: 1,
            gap: 7,
            padding: 12,
            backgroundColor: c.surface,
            borderRadius: 17,
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: 32,
              height: 22,
              borderBottomLeftRadius: 30,
              borderTopRightRadius: 17,
              backgroundColor: tint,
              opacity: 0.55,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={momentPicker
              ? space.title + (status.done ? ", already completed" : ", link moment and mark done")
              : "Open " + space.title}
            disabled={!!momentPicker && (momentPicker.busy || status.done)}
            onPress={() => momentPicker ? momentPicker.onLink(habit) : edit(habit)}
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 14,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: tint,
              }}
            >
              <HabitArt icon={space.icon} />
            </View>
            <View style={{ flex: 1 }}>
              <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                {space.title}
              </JListText>
              <JListText style={{ color: c.muted, fontSize: 12 }}>
                {missed && !manage && (
                  <JListText style={{ color: "#B6633B" }}>Missed · </JListText>
                )}
                {paused && manage ? "Paused · " : ""}
                {recurring
                  ? "Streak " +
                    habitStreak(habit, entries, records, date) +
                    " days · "
                  : ""}
                {schedule}
                {space.target ? " · " + space.target : ""}
                {space.notify ? " · " + space.time : ""}
              </JListText>
            </View>
            {momentPicker && (
              <JListText style={{ color: status.done ? c.muted : c.lavender, fontSize: 13 }}>
                {status.done ? "Completed" : "Link & finish"}
              </JListText>
            )}
          </Pressable>
          {!!space.cue && (
            <JListText style={{ color: c.muted }}>{space.cue}</JListText>
          )}
          {!manage && !momentPicker && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
              {source && onEntry && (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={5}
                  onPress={() => onEntry(source)}
                >
                  <JListText style={{ color: c.lavender }}>
                    View linked mood log
                  </JListText>
                </Pressable>
              )}
              {showingToday && !status.done && onLog && (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={5}
                  onPress={() => onLog(habit)}
                >
                  <JListText style={{ color: c.lavender }}>
                    Log a moment
                  </JListText>
                </Pressable>
              )}
            </View>
          )}
          {!manage && !momentPicker && showingToday && late && (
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
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSelectedId(habit.id);
                  setReturnToAll(true);
                  setPanel("delete");
                }}
              >
                <JListText style={{ color: c.muted }}>Delete</JListText>
              </Pressable>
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
                  void run(() =>
                    useJournal
                      .getState()
                      .saveHabitRecord({ ...habit, archivedOn: today }),
                  );
                }}
              >
                <JListText style={{ color: c.muted }}>
                  {recurring ? "Archive" : "Dismiss"}
                </JListText>
              </Pressable>
            </View>
          )}
        </View>
      </Animated.View>
    );
  };
  if (!ready) return null;
  if (momentPicker) {
    return (
      <View style={{ gap: 10 }}>
        {due.length ? due.map((habit) => row(habit)) : (
          <JListText style={{ color: c.muted }}>No habits scheduled for this day.</JListText>
        )}
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      {creationText === undefined && (
        <>
          {needsReminder && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                "Set a reminder for " + needsReminder.space.title
              }
              onPress={() => edit(needsReminder, true)}
              style={{
                backgroundColor: "#F7DFC9",
                borderRadius: 22,
                padding: 16,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
              }}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <JListText
                  style={{
                    color: "#462F25",
                    fontFamily: "Nunito_800ExtraBold",
                  }}
                >
                  Set a reminder
                </JListText>
                <JListText style={{ color: "#634B3D", fontSize: 13 }}>
                  {needsReminder.space.title}
                </JListText>
              </View>
              <HabitArt icon="sun" size={36} />
            </Pressable>
          )}
          {mode === "insights" ? (
            <>
              <JListText style={s.heading}>Habits this week</JListText>
              <JListText>
                {definitions.reduce(
                  (total, h) =>
                    total +
                    habitWeek(
                      h,
                      entries,
                      records,
                      weekStart(today),
                      today,
                    ).filter((d) => d.done).length,
                  0,
                )}{" "}
                check-ins this week
              </JListText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: "center",
                  gap: 10,
                }}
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
                    const done = week.filter((d) => d.planned && d.done).length;
                    const percent = total
                      ? Math.round((100 * done) / total)
                      : 0;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          "Open " + habit.space.title + " progress"
                        }
                        onPress={() => edit(habit)}
                        key={habit.id}
                        style={{ width: 78, gap: 5 }}
                      >
                        <View
                          style={{
                            height: 144,
                            backgroundColor: c.soft,
                            borderRadius: 26,
                            overflow: "hidden",
                            justifyContent: "flex-end",
                          }}
                        >
                          <Animated.View
                            layout={
                              motion
                                ? LinearTransition.duration(240)
                                : undefined
                            }
                            style={{
                              borderRadius: 26,
                              height: (percent + "%") as `${number}%`,
                              backgroundColor: [
                                "#AC6748",
                                "#81A347",
                                "#AC73BE",
                                "#CC7958",
                              ][index % 4],
                            }}
                          />
                        </View>
                        <View style={{ alignSelf: "center" }}>
                          <HabitArt icon={habit.space.icon} size={20} />
                        </View>
                        <JListText style={{ textAlign: "center" }}>
                          {percent}%
                        </JListText>
                        <JListText
                          numberOfLines={2}
                          style={{ fontSize: 12, textAlign: "center" }}
                        >
                          {habit.space.title}
                        </JListText>
                      </Pressable>
                    );
                  })}
              </ScrollView>
              {definitions
                .filter(
                  (habit) =>
                    habit.space.kind === "habit" &&
                    (!habit.archivedOn ||
                      habit.archivedOn >= today.slice(0, 8) + "01"),
                )
                .map((habit) => {
                  const first = today.slice(0, 7) + "-01";
                  const start = weekStart(first);
                  const end = new Date(
                    Date.UTC(
                      Number(first.slice(0, 4)),
                      Number(first.slice(5, 7)),
                      0,
                    ),
                  ).getUTCDate();
                  const columns = Array.from({ length: 6 }, (_, i) =>
                    shiftDay(start, i * 7),
                  ).filter((d) => d <= first.slice(0, 8) + end);
                  const month = new Intl.DateTimeFormat(undefined, {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(first + "T12:00:00Z"));
                  return (
                    <View
                      key={habit.id}
                      style={{
                        gap: 8,
                        paddingVertical: 12,
                        borderBottomWidth: 1,
                        borderColor: c.line,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <JListText
                          style={{ flex: 1, fontFamily: "Nunito_700Bold" }}
                        >
                          {habit.space.title}
                        </JListText>
                        {(
                          [
                            ["#478762", "Done"],
                            ["#DEAB89", "Missed"],
                          ] as const
                        ).map(([color, label]) => (
                          <View
                            key={label}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <View
                              style={{
                                width: 9,
                                height: 9,
                                borderRadius: 2,
                                backgroundColor: color,
                              }}
                            />
                            <JListText style={{ fontSize: 11, color: c.muted }}>
                              {label}
                            </JListText>
                          </View>
                        ))}
                      </View>
                      <JListText style={{ fontSize: 12, color: c.muted }}>
                        {month}
                      </JListText>
                      <View style={{ flexDirection: "row", gap: 4 }}>
                        <View style={{ gap: 3, paddingTop: 19 }}>
                          {habitWeekdays.map(([, d]) => (
                            <JListText
                              key={d}
                              style={{
                                height: 20,
                                lineHeight: 20,
                                fontSize: 10,
                                color: c.muted,
                              }}
                            >
                              {d}
                            </JListText>
                          ))}
                        </View>
                        {columns.map((week) => {
                          const weekEnd = shiftDay(week, 6);
                          return (
                            <View key={week} style={{ flex: 1, gap: 3 }}>
                              <JListText
                                style={{
                                  height: 16,
                                  lineHeight: 16,
                                  fontSize: 10,
                                  color: c.muted,
                                  textAlign: "center",
                                }}
                              >
                                {week < first ? 1 : Number(week.slice(-2))}–
                                {weekEnd.slice(0, 7) === first.slice(0, 7)
                                  ? Number(weekEnd.slice(-2))
                                  : end}
                              </JListText>
                              {habitWeek(
                                habit,
                                entries,
                                records,
                                week,
                                today,
                              ).map((d) => {
                                const inside =
                                  d.date.slice(0, 7) === today.slice(0, 7);
                                const missed =
                                  d.planned && d.date < today && !d.done;
                                return (
                                  <View
                                    key={d.date}
                                    accessible={inside}
                                    accessibilityLabel={
                                      d.date +
                                      " " +
                                      (d.done
                                        ? "completed"
                                        : missed
                                          ? "missed"
                                          : "no completion")
                                    }
                                    style={{
                                      height: 20,
                                      borderRadius: 3,
                                      justifyContent: "center",
                                      backgroundColor: !inside
                                        ? "transparent"
                                        : d.done
                                          ? "#478762"
                                          : missed
                                            ? "#DEAB89"
                                            : c.line,
                                    }}
                                  >
                                    {inside && (
                                      <JListText
                                        style={{
                                          textAlign: "center",
                                          fontSize: 10,
                                          lineHeight: 14,
                                          color: d.done
                                            ? "white"
                                            : missed
                                              ? "#483023"
                                              : c.ink,
                                        }}
                                      >
                                        {Number(d.date.slice(-2))}
                                      </JListText>
                                    )}
                                  </View>
                                );
                              })}
                            </View>
                          );
                        })}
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
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <JListText style={s.heading}>
                  {showingToday ? "Daily routine" : "Habits for this day"}
                </JListText>
                {mode === "today" && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setPanel("all")}
                    hitSlop={8}
                  >
                    <JListText style={{ color: c.lavender }}>
                      My habits
                    </JListText>
                  </Pressable>
                )}
              </View>
              <View style={{ gap: 10 }}>
                {due.map((habit, index) =>
                  row(habit, false, index === due.length - 1),
                )}
              </View>
              {!due.length && (
                <JListText style={{ color: c.muted }}>
                  {!showingToday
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
              {mode === "insights" && (
                <View style={s.half}>
                  <JAction
                    secondary
                    label="My habits"
                    onPress={() => setPanel("all")}
                  />
                </View>
              )}
            </View>
          )}
        </>
      )}
      {!!activePanel && (
        <JournalModal
          keyboardFocus
          busy={busy}
          onBack={returnToAll ? () => close(true) : undefined}
          onClose={() => close()}
          title={
            activePanel === "all"
              ? "My habits"
              : activePanel === "pause"
                ? "Take a break"
                : activePanel === "delete"
                  ? "Delete habit"
                  : activePanel === "dismiss"
                    ? "Put this aside"
                    : selected
                      ? selected.space.kind === "habit"
                        ? "Edit habit"
                        : "Edit reminder"
                      : editedSpace?.kind === "once"
                        ? "New reminder"
                        : "New habit"
          }
        >
          <KeyboardScroll
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 22, gap: 16 }}
          >
            {activePanel === "all" && (
              <>
                <View
                  style={{
                    backgroundColor: "#E2EACF",
                    borderRadius: 22,
                    padding: 16,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <HabitArt size={38} />
                  <JListText
                    style={{
                      color: "#34412E",
                      fontFamily: "Nunito_800ExtraBold",
                    }}
                  >
                    {visible.length} in your routine
                  </JListText>
                </View>
                {visible.map((habit) => row(habit, true))}
                {definitions.some(
                  (h) => h.archivedOn && h.archivedOn <= today,
                ) && <JListText style={s.heading}>Archived</JListText>}
                {definitions
                  .filter((h) => h.archivedOn && h.archivedOn <= today)
                  .map((h) => (
                    <View
                      key={h.id}
                      style={{
                        flexDirection: "row",
                        gap: 8,
                        alignItems: "center",
                      }}
                    >
                      <HabitArt icon={h.space.icon} />
                      <JListText style={{ flex: 1 }}>{h.space.title}</JListText>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setSelectedId(h.id);
                          setReturnToAll(true);
                          setPanel("delete");
                        }}
                      >
                        <JListText>Delete</JListText>
                      </Pressable>
                    </View>
                  ))}
                <JListText style={s.heading}>Try a small habit</JListText>
                <View style={s.pair}>
                  {(
                    [
                      {
                        title: "Read one page",
                        icon: "book",
                        color: "#F9DBCA",
                      },
                      {
                        title: "Take a short walk",
                        icon: "walk",
                        color: "#DEE7F6",
                      },
                    ] as const
                  ).map((item) => (
                    <Pressable
                      key={item.icon}
                      accessibilityRole="button"
                      onPress={() => {
                        edit();
                        setDraft(
                          (d) =>
                            d && { ...d, title: item.title, icon: item.icon },
                        );
                      }}
                      style={{
                        flex: 1,
                        backgroundColor: item.color,
                        borderRadius: 20,
                        padding: 16,
                        gap: 8,
                      }}
                    >
                      <HabitArt icon={item.icon} />
                      <JListText style={{ color: "#35313C" }}>
                        {item.title}
                      </JListText>
                    </Pressable>
                  ))}
                </View>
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
                <View pointerEvents={busy ? "none" : "auto"}>
                  <HabitFields
                    lockKind={!!selected}
                    value={editedSpace}
                    onChange={setDraft}
                    today={today}
                  />
                </View>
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
            {activePanel === "delete" && selected && (
              <>
                <JListText>
                  Delete {selected.space.title} and its tracking history? Your
                  journal moments will stay in your journal.
                </JListText>
                <JAction
                  label="Delete habit"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await useJournal
                        .getState()
                        .saveHabitRecord({ ...selected, deleted: true });
                      close(true);
                    })
                  }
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
          {activePanel === "edit" && editedSpace && (
            <View
              style={{
                paddingHorizontal: 20,
                paddingVertical: 12,
                backgroundColor: c.bg,
                borderTopColor: c.line,
                borderTopWidth: 1,
              }}
            >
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
            </View>
          )}
        </JournalModal>
      )}
      <FeedbackToast message={error || reminderError} />
    </View>
  );
}
