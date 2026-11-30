import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { addDays } from "../../src/core/schedule";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorText,
  Field,
  Icon,
  Label,
  Screen,
  Section,
  styles,
  Title,
  useTask,
} from "../../src/components/ui";
import {
  categoryColors,
  categoryIcons,
} from "../../src/components/journey";
import { sessionTarget, usesWholeUnits } from "../../src/core/measurement";
import { useTheme } from "../../src/theme/useTheme";

export default function Mission() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useDaywriteStore();
  const mission = store.data.missions.find((m) => m.id === id);
  const journey = store.data.journeys.find((j) => j.id === mission?.journeyId);
  const task = useTask();
  const t = useTheme();
  const [value, setValue] = useState(
    String(mission?.actualValue || (journey && usesWholeUnits(journey)
      ? Math.floor(mission?.quantity ?? 0)
      : Number((mission?.quantity ?? 0).toPrecision(8)))),
  );
  const [minutes, setMinutes] = useState(
    String(mission?.actualMinutes || mission?.minutes || 0),
  );
  const [reflection, setReflection] = useState(mission?.reflection ?? "");
  const [date, setDate] = useState(addDays(mission?.date ?? "2026-01-01", 1));
  const [reason, setReason] = useState("");
  const [success, setSuccess] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (mission?.status !== "in_progress") return;
    const start = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [mission?.status]);
  if (!mission || !journey)
    return (
      <Screen back>
        <Empty
          title="Session unavailable"
          description="This session may belong to another account or an older plan."
        />
      </Screen>
    );
  const done = mission.status === "completed";
  const save = (complete: boolean) =>
    task.run(async () => {
      if (complete)
        await store.completeMission(
          id,
          Number(value),
          Number(minutes),
          reflection,
        );
      else
        await store.partialMission(
          id,
          Number(value),
          Number(minutes),
          reflection,
        );
      setSuccess(true);
    }, complete ? "Session completed" : "Progress recorded");
  return (
    <Screen back title="One meaningful step">
      <View
        style={{
          alignSelf: "flex-start",
          padding: 18,
          borderRadius: 22,
          backgroundColor: categoryColors[journey.category],
        }}
      >
        <Icon
          name={done ? "checkmark" : categoryIcons[journey.category]}
          size={32}
          color="#344054"
        />
      </View>
      <Label muted style={[styles.eyebrow, { marginTop: 18 }]}>
        {journey.title}
      </Label>
      <Title>{mission.title}</Title>
      <Label muted>{mission.description}</Label>
      <View style={[styles.wrap, { marginVertical: 16 }]}>
        <Chip label={mission.date} />
        <Chip label={`${mission.minutes} min`} />
        <Chip label={mission.status.replace("_", " ")} selected={done} />
      </View>
      <Card>
        <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
          Your small step
        </Label>
        <Label style={{ fontSize: 26, fontFamily: "Nunito_800ExtraBold" }}>
          {sessionTarget(journey, mission.quantity)}
        </Label>
        <Label muted style={{ fontSize: 13 }}>
          Any amount of meaningful progress counts.
        </Label>
      </Card>
      {success && (
        <Card style={{ backgroundColor: t.secondary, marginTop: 14 }}>
          <Icon name="checkmark-circle-outline" color={t.strong} size={30} />
          <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
            That’s a step worth celebrating.
          </Label>
          <Label muted>Your progress is saved on this device.</Label>
          <Button
            label="Back to today"
            onPress={() => router.replace("/(tabs)")}
          />
        </Card>
      )}
      {!done && mission.status !== "rescheduled" && (
        <>
          <Section title="Make it your own" />
          <View style={styles.row}>
            <Button
              style={{ flex: 1 }}
              label={
                mission.status === "in_progress"
                  ? "Pause session"
                  : "Start session"
              }
              icon={
                mission.status === "in_progress"
                  ? "pause-outline"
                  : "play-outline"
              }
              variant="secondary"
              onPress={() =>
                task
                  .run(() => {
                    if (mission.status === "in_progress")
                      return store.pauseMission(id, elapsed / 60);
                    setElapsed(0);
                    return store.startMission(id);
                  })
                  .then(() => {})
              }
            />
            {mission.status === "in_progress" && (
              <Label accessibilityLiveRegion="polite">
                {Math.floor(elapsed / 60)}:
                {String(elapsed % 60).padStart(2, "0")}
              </Label>
            )}
          </View>
          <Field
            label={`Total progress this session (${mission.unit})`}
            value={value}
            onChangeText={setValue}
            keyboardType="decimal-pad"
          />
          <Field
            label="Actual minutes"
            value={minutes}
            onChangeText={setMinutes}
            keyboardType="number-pad"
          />
          <Field
            label="A reflection (optional)"
            value={reflection}
            onChangeText={setReflection}
            multiline
            placeholder="What did you learn or notice?"
            maxLength={3000}
          />
          <Button
            label="Complete this step"
            icon="checkmark"
            loading={task.busy}
            onPress={() => save(true)}
          />
          <Button
            label="Save partial progress"
            variant="secondary"
            loading={task.busy}
            onPress={() => save(false)}
          />
          <Label muted style={{ fontSize: 12, textAlign: "center" }}>
            Use the total done in this session. Repeated saves update the
            difference.
          </Label>
          <Section title="When plans change" />
          <Field
            label="Reason (optional)"
            value={reason}
            onChangeText={setReason}
            maxLength={500}
          />
          <Field
            label="Move to date (YYYY-MM-DD)"
            value={date}
            onChangeText={setDate}
          />
          <Button
            label="Reschedule and preserve history"
            variant="secondary"
            onPress={() =>
              task
                .run(async () => {
                  await store.rescheduleMission(id, date, reason);
                  router.back();
                })
                .then(() => {})
            }
          />
          <Button
            label="Skip this session"
            variant="ghost"
            onPress={() =>
              task
                .run(async () => {
                  await store.skipMission(id, reason);
                  router.back();
                })
                .then(() => {})
            }
          />
        </>
      )}
      <ErrorText message={task.error} />
      <Button
        label="Open journey & notes"
        variant="ghost"
        onPress={() => router.push(`/journey/${journey.id}`)}
      />
    </Screen>
  );
}
