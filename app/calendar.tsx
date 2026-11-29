import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
import { addDays, localDate, weekday } from "../src/core/schedule";
import {
  Button,
  Card,
  Chip,
  Empty,
  Icon,
  Label,
  Screen,
  Section,
  styles,
} from "../src/components/ui";
import { MissionCard } from "../src/components/journey";
import { useTheme } from "../src/theme/useTheme";

export default function Calendar() {
  const { date: param } = useLocalSearchParams<{ date?: string }>();
  const { data } = useDaywriteStore();
  const t = useTheme();
  const today = localDate(new Date(), data.preferences.timezone);
  const [selected, setSelected] = useState(
    param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : today,
  );
  const [month, setMonth] = useState(selected.slice(0, 7));
  const [view, setView] = useState<"month" | "week">("month");
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    void useDaywriteStore
      .getState()
      .ensureMissionsForDate(selected)
      .catch(() => {});
  }, [selected]);
  const start = `${month}-01`;
  const offset = (weekday(start) - data.preferences.weekStartsOn + 7) % 7;
  const days = Array.from({ length: view === "month" ? 42 : 7 }, (_, i) =>
    addDays(
      view === "month"
        ? addDays(start, -offset)
        : addDays(
            selected,
            -((weekday(selected) - data.preferences.weekStartsOn + 7) % 7),
          ),
      i,
    ),
  );
  const visible = data.missions.filter(
    (m) =>
      (filter === "all" || m.journeyId === filter) &&
      m.status !== "rescheduled",
  );
  const agenda = visible.filter((m) => m.date === selected);
  const move = (delta: number) => {
    if (view === "week") {
      setSelected(addDays(selected, delta * 7));
      return;
    }
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + delta);
    setMonth(d.toISOString().slice(0, 7));
  };
  return (
    <Screen
      back
      title="Make room for progress"
      subtitle="Your goals, at a human pace."
    >
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <View style={styles.row}>
          <Chip
            label="Month"
            selected={view === "month"}
            onPress={() => setView("month")}
          />
          <Chip
            label="Week"
            selected={view === "week"}
            onPress={() => setView("week")}
          />
        </View>
        <Button
          label="Today"
          variant="ghost"
          onPress={() => {
            setSelected(today);
            setMonth(today.slice(0, 7));
          }}
        />
      </View>
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", marginVertical: 14 },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous period"
          onPress={() => move(-1)}
          style={styles.iconButton}
        >
          <Icon name="chevron-back" />
        </Pressable>
        <Label style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 20 }}>
          {new Date(
            `${view === "week" ? selected : start}T12:00:00Z`,
          ).toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </Label>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next period"
          onPress={() => move(1)}
          style={styles.iconButton}
        >
          <Icon name="chevron-forward" />
        </Pressable>
      </View>
      <Card style={{ padding: 10 }}>
        <View style={{ flexDirection: "row" }}>
          {Array.from(
            { length: 7 },
            (_, i) =>
              ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][
                (i + data.preferences.weekStartsOn) % 7
              ],
          ).map((day) => (
            <Label
              key={day}
              muted
              style={{
                width: "14.2857%",
                textAlign: "center",
                fontSize: 11,
                paddingVertical: 8,
              }}
            >
              {day}
            </Label>
          ))}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {days.map((date) => {
            const active = date === selected;
            const sessions = visible.filter((m) => m.date === date);
            const completed = sessions.filter(
              (m) => m.status === "completed",
            ).length;
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={`${date}, ${sessions.length} sessions, ${completed} completed`}
                accessibilityState={{ selected: active }}
                onPress={() => setSelected(date)}
                style={{
                  width: "14.2857%",
                  minHeight: 53,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 14,
                  backgroundColor: active
                    ? t.strong
                    : date === today
                      ? t.secondary
                      : "transparent",
                  opacity: date.startsWith(month) || view === "week" ? 1 : 0.4,
                  gap: 4,
                }}
              >
                <Label
                  style={{
                    fontFamily: "Nunito_700Bold",
                    color: active ? t.surface : t.text,
                  }}
                >
                  {Number(date.slice(-2))}
                </Label>
                <View style={{ flexDirection: "row", gap: 3, height: 5 }}>
                  {sessions.slice(0, 3).map((m) => (
                    <View
                      key={m.id}
                      style={{
                        width: 4,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor:
                          m.status === "completed"
                            ? active
                              ? t.primary
                              : t.strong
                            : m.status === "skipped"
                              ? "#B33D48"
                              : active
                                ? t.surface
                                : t.accent,
                      }}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <View style={[styles.wrap, { marginVertical: 14 }]}>
        <Chip
          label="All journeys"
          selected={filter === "all"}
          onPress={() => setFilter("all")}
        />
        {data.journeys.map((j) => (
          <Chip
            key={j.id}
            label={j.title}
            selected={filter === j.id}
            onPress={() => setFilter(j.id)}
          />
        ))}
      </View>
      <Section title={selected === today ? "Today’s agenda" : selected} />
      {agenda.map((m) => (
        <View key={m.id}>
          {m.date < today && !["completed", "skipped"].includes(m.status) && (
            <Label style={{ fontSize: 12, color: t.muted, marginBottom: 5 }}>
              Session passed · completed work is always kept
            </Label>
          )}
          <MissionCard
            mission={m}
            journey={data.journeys.find((j) => j.id === m.journeyId)}
          />
        </View>
      ))}
      {!agenda.length && (
        <Empty
          icon="cafe-outline"
          title="A little breathing room"
          description="No generated sessions on this day. Your plan keeps the next seven scheduled sessions ready. Rest days and planned breaks are never missed sessions."
        />
      )}
      {data.journeys.flatMap((j) =>
        j.milestones
          .filter((m) => !m.completed && j.targetDate === selected)
          .map((m) => (
            <Card key={m.id}>
              <Label style={{ fontFamily: "Nunito_700Bold" }}>
                Upcoming milestone · {j.title}
              </Label>
              <Label>{m.title}</Label>
            </Card>
          )),
      )}
      <Label muted style={{ fontSize: 12, marginTop: 20 }}>
        Dots mark scheduled sessions. Open a session for its status, progress,
        notes, or to reschedule.
      </Label>
    </Screen>
  );
}
