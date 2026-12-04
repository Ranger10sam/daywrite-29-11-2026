import { habitReminderCopy } from "./habitReminderCopy";
import { HabitArt, habitArt } from "./HabitArt";
import { useState } from "react";
import { Pressable, Switch, TextInput, View } from "react-native";
import type { HabitDraft } from "./habits";
import { shiftDay } from "./metrics";
import { JListText, useJournalColors, journalStyles as s } from "./ui";

export const habitWeekdays = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [0, "Sun"],
] as const;

export function HabitChoice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useJournalColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: 42,
        justifyContent: "center",
        paddingHorizontal: 12,
        borderRadius: 16,
        backgroundColor: selected ? c.soft : c.surface,
        borderWidth: 1,
        borderColor: selected ? c.lavender : c.line,
      }}
    >
      <JListText style={{ fontSize: 13, color: selected ? c.ink : c.muted }}>
        {label}
      </JListText>
    </Pressable>
  );
}

export function HabitDate({
  label,
  today,
  value,
  onChange,
}: {
  label: string;
  today: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const c = useJournalColors();
  const shortcuts = [
    [today, "Today"],
    [shiftDay(today, 1), "Tomorrow"],
    [shiftDay(today, 7), "In a week"],
  ] as const;
  return (
    <View style={{ gap: 8 }}>
      <JListText>{label}</JListText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {shortcuts.map(([date, title]) => (
          <HabitChoice
            key={date}
            label={title}
            selected={date === value}
            onPress={() => onChange(date)}
          />
        ))}
      </View>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={c.muted}
        maxLength={10}
        style={[
          s.input,
          {
            color: c.ink,
            backgroundColor: c.surface,
            paddingHorizontal: 14,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: c.line,
          },
        ]}
      />
    </View>
  );
}

// The same compact editor is used for AI suggestions and manual habits.
export function HabitFields({
  value,
  onChange,
  today,
  lockKind = false,
}: {
  value: HabitDraft;
  onChange: (draft: HabitDraft) => void;
  today: string;
  lockKind?: boolean;
}) {
  const preview = habitReminderCopy(value);
  const c = useJournalColors();
  const [details, setDetails] = useState(Boolean(value.target || value.cue));
  const change = (patch: Partial<HabitDraft>) =>
    onChange({ ...value, ...patch });
  const fieldStyle = [
    s.input,
    {
      color: c.ink,
      backgroundColor: c.surface,
      paddingHorizontal: 14,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
    },
  ];
  return (
    <View style={{ gap: 14 }}>
      <JListText>Habit icon</JListText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(Object.keys(habitArt) as (keyof typeof habitArt)[]).map((icon) => (
          <Pressable
            key={icon}
            accessibilityRole="button"
            accessibilityLabel={icon + " icon"}
            accessibilityState={{ selected: (value.icon ?? "plant") === icon }}
            onPress={() => change({ icon })}
            style={{
              padding: 6,
              borderRadius: 14,
              backgroundColor:
                (value.icon ?? "plant") === icon ? c.soft : c.surface,
            }}
          >
            <HabitArt icon={icon} />
          </Pressable>
        ))}
      </View>
      {!lockKind && (
        <View style={s.pair}>
          <View style={s.half}>
            <HabitChoice
              label="Habit"
              selected={value.kind === "habit"}
              onPress={() =>
                change({ kind: "habit", date: today, weekdays: undefined })
              }
            />
          </View>
          <View style={s.half}>
            <HabitChoice
              label="Just once"
              selected={value.kind === "once"}
              onPress={() =>
                change({
                  kind: "once",
                  date: shiftDay(today, 1),
                  weekdays: undefined,
                })
              }
            />
          </View>
        </View>
      )}
      <View style={{ gap: 5 }}>
        <JListText>Habit name</JListText>
        <TextInput
          accessibilityLabel="Action"
          value={value.title}
          maxLength={120}
          placeholder="Read one page"
          placeholderTextColor={c.muted}
          onChangeText={(title) => change({ title })}
          style={fieldStyle}
        />
      </View>
      {value.kind === "habit" ? (
        <>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <JListText>Repeat on</JListText>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => change({ weekdays: undefined })}
            >
              <JListText style={{ color: c.lavender }}>
                {value.weekdays ? "Select every day" : "Every day"}
              </JListText>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {habitWeekdays.map(([day, label]) => {
              const selectedDays =
                value.weekdays ?? habitWeekdays.map(([d]) => d);
              const selected = selectedDays.includes(day);
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    const next = selected
                      ? selectedDays.filter((d) => d !== day)
                      : [...selectedDays, day];
                    if (next.length)
                      change({
                        weekdays: next.length === 7 ? undefined : next.sort(),
                      });
                  }}
                  style={{
                    flex: 1,
                    minHeight: 40,
                    borderRadius: 24,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: selected ? c.ink : c.surface,
                  }}
                >
                  <JListText
                    style={{ fontSize: 12, color: selected ? c.bg : c.muted }}
                  >
                    {label}
                  </JListText>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <HabitDate
          label="Which date?"
          today={today}
          value={value.date}
          onChange={(date) => change({ date })}
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: details }}
        onPress={() => setDetails(!details)}
        style={{ paddingVertical: 8 }}
      >
        <JListText style={{ color: c.lavender }}>
          {details ? "−" : "+"} Goal and cue (optional)
        </JListText>
      </Pressable>
      {details && (
        <View style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <JListText>Small goal · optional</JListText>
            <TextInput
              accessibilityLabel="Small goal"
              placeholder="For example, 5 pages or 10 minutes"
              placeholderTextColor={c.muted}
              maxLength={80}
              value={value.target ?? ""}
              onChangeText={(target) => change({ target })}
              style={fieldStyle}
            />
          </View>
          <View style={{ gap: 5 }}>
            <JListText>After what?</JListText>
            <TextInput
              accessibilityLabel="After what?"
              value={value.cue}
              maxLength={250}
              placeholder="After my first cup of tea"
              placeholderTextColor={c.muted}
              onChangeText={(cue) => change({ cue })}
              style={fieldStyle}
            />
          </View>
        </View>
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <JListText>Remind me on this device</JListText>
        <Switch
          accessibilityLabel="Remind me on this device"
          value={value.notify}
          onValueChange={(notify) => change({ notify })}
        />
      </View>
      {value.notify && (
        <>
          <TextInput
            accessibilityLabel="Reminder time in 24 hour format"
            value={value.time}
            maxLength={5}
            placeholder="HH:mm"
            placeholderTextColor={c.muted}
            onChangeText={(time) => change({ time })}
            style={fieldStyle}
          />
          {!!preview.title && (
            <View style={{ gap: 3 }}>
              <JListText style={{ color: c.muted, fontSize: 12 }}>
                Notification preview
              </JListText>
              <JListText style={{ fontFamily: "Nunito_700Bold" }}>
                {preview.title}
              </JListText>
              <JListText style={{ color: c.muted }}>{preview.body}</JListText>
            </View>
          )}
        </>
      )}
    </View>
  );
}
