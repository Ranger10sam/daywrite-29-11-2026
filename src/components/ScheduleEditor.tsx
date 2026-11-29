import { View } from "react-native";
import { useState } from "react";
import { Chip, Field, Label, styles } from "./ui";
import { NumericField } from "./NumericField";
import type { Schedule } from "../core/types";

export function ScheduleEditor({
  value,
  onChange,
}: {
  value: Schedule;
  onChange: (s: Schedule) => void;
}) {
  const patch = (p: Partial<Schedule>) => onChange({ ...value, ...p });
  const [datesText, setDatesText] = useState(value.dates.join(", "));
  return (
    <View style={{ gap: 8 }}>
      <Label style={{ fontFamily: "Nunito_800ExtraBold", marginTop: 10 }}>
        A rhythm that fits your life
      </Label>
      <View style={styles.wrap}>
        {(
          [
            ["daily", "Every day"],
            ["weekdays", "Weekdays"],
            ["everyN", "Every N days"],
            ["weeklyFrequency", "Times a week"],
            ["dates", "Custom dates"],
          ] as const
        ).map(([kind, label]) => (
          <Chip
            key={kind}
            label={label}
            selected={value.kind === kind}
            onPress={() => patch({ kind })}
          />
        ))}
      </View>
      {(value.kind === "weekdays" || value.kind === "weeklyFrequency") && (
        <View style={styles.wrap}>
          {["S", "M", "T", "W", "T", "F", "S"].map((label, day) => (
            <Chip
              key={day}
              label={label}
              selected={value.weekdays.includes(day)}
              onPress={() =>
                patch({
                  weekdays: value.weekdays.includes(day)
                    ? value.weekdays.filter((d) => d !== day)
                    : [...value.weekdays, day],
                })
              }
            />
          ))}
        </View>
      )}
      {value.kind === "everyN" && (
        <NumericField
          label="Repeat every how many days?"
          keyboardType="number-pad"
          value={value.everyN}
          onChangeValue={(everyN) => patch({ everyN })}
        />
      )}
      {value.kind === "weeklyFrequency" && (
        <NumericField
          label="Sessions per week (1–7)"
          value={value.weeklyFrequency}
          keyboardType="number-pad"
          onChangeValue={(weeklyFrequency) => patch({ weeklyFrequency })}
        />
      )}
      {value.kind === "dates" && (
        <Field
          label="Dates, separated by commas (YYYY-MM-DD)"
          value={datesText}
          onChangeText={(s) => {
            setDatesText(s);
            patch({
              dates: s
                .split(",")
                .map((d) => d.trim())
                .filter(Boolean),
            });
          }}
          autoCapitalize="none"
        />
      )}
      <Field
        label="Preferred time (24-hour HH:MM)"
        value={value.time}
        onChangeText={(time) => patch({ time })}
        keyboardType="numbers-and-punctuation"
      />
      <Field
        label="Journey timezone"
        value={value.timezone}
        onChangeText={(timezone) => patch({ timezone })}
        autoCapitalize="none"
      />
      <Label muted style={{ fontSize: 12 }}>
        Dates follow this timezone, including daylight-saving changes.
      </Label>
      <Label style={{ fontFamily: "Nunito_700Bold", fontSize: 14 }}>
        Planned rest days
      </Label>
      <View style={styles.wrap}>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, day) => (
          <Chip
            key={day}
            label={label}
            selected={value.restDays.includes(day)}
            onPress={() =>
              patch({
                restDays: value.restDays.includes(day)
                  ? value.restDays.filter((d) => d !== day)
                  : [...value.restDays, day],
              })
            }
          />
        ))}
      </View>
      <Field
        label="Planned break start (optional YYYY-MM-DD)"
        value={value.breaks[0]?.start ?? ""}
        onChangeText={(start) =>
          patch({
            breaks: start
              ? [{ start, end: value.breaks[0]?.end ?? start }]
              : [],
          })
        }
      />
      {value.breaks.length > 0 && (
        <Field
          label="Planned break end (YYYY-MM-DD)"
          value={value.breaks[0]?.end ?? ""}
          onChangeText={(end) =>
            patch({ breaks: [{ start: value.breaks[0]!.start, end }] })
          }
        />
      )}
    </View>
  );
}
