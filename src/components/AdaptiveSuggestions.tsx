import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { adaptations, plannedSessionQuantity } from "../core/engine";
import { recommendationKey } from "../core/insights";
import { localDate } from "../core/schedule";
import type { Adaptation, Journey, Schedule } from "../core/types";
import { useDaywriteStore } from "../store/useDaywriteStore";
import {
  Button,
  Card,
  ErrorText,
  Field,
  Icon,
  Label,
  Section,
  styles,
  useTask,
} from "./ui";
import { ScheduleEditor } from "./ScheduleEditor";
import { useTheme } from "../theme/useTheme";

export function AdaptiveSuggestions({ journey }: { journey: Journey }) {
  const store = useDaywriteStore();
  const t = useTheme();
  const today = localDate(new Date(), journey.schedule.timezone);
  const dismissed = store.data.preferences.dismissedRecommendationKeys ?? [];
  const suggestions = adaptations(journey, store.data.missions, today).filter(
    (a) =>
      !dismissed.includes(
        recommendationKey(journey, a.kind, store.data.missions, today),
      ) &&
      !(
        a.kind === "shorter" &&
        (a.suggestedMinutes ?? journey.sessionMinutes) >= journey.sessionMinutes
      ),
  );
  if (
    !store.data.preferences.personalization ||
    journey.status !== "active" ||
    !suggestions.length
  )
    return null;
  return (
    <>
      <Section title="A plan that learns with you" />
      {suggestions.map((suggestion) => (
        <Suggestion
          key={recommendationKey(
            journey,
            suggestion.kind,
            store.data.missions,
            today,
          )}
          journey={journey}
          suggestion={suggestion}
          onDismiss={async () => {
            const key = recommendationKey(
              journey,
              suggestion.kind,
              store.data.missions,
              today,
            );
            await store.updatePreferences({
              dismissedRecommendationKeys: [
                ...dismissed.filter((k) => k !== key),
                key,
              ].slice(-500),
            });
          }}
        />
      ))}
      <Label muted style={{ fontSize: 12, marginTop: 8, color: t.muted }}>
        Based on your recorded sessions. Personalization can be turned off in
        Profile.
      </Label>
    </>
  );
}

function Suggestion({
  journey,
  suggestion,
  onDismiss,
}: {
  journey: Journey;
  suggestion: Adaptation;
  onDismiss: () => Promise<void>;
}) {
  const store = useDaywriteStore();
  const t = useTheme();
  const task = useTask();
  const [review, setReview] = useState(false);
  const [minutes, setMinutes] = useState(
    String(suggestion.suggestedMinutes ?? journey.sessionMinutes),
  );
  const [schedule, setSchedule] = useState<Schedule>(journey.schedule);
  const apply = () =>
    task.run(async () => {
      if (suggestion.kind === "shorter") {
        const amount = Number(minutes);
        if (
          !Number.isInteger(amount) ||
          amount < 1 ||
          amount >= journey.sessionMinutes
        )
          throw new Error(
            "Choose a whole number of minutes below your current session length.",
          );
        await store.updateJourney(journey.id, {
          sessionMinutes: amount,
          sessionQuantity:
            (plannedSessionQuantity(journey) * amount) / journey.sessionMinutes,
        });
      } else if (suggestion.kind === "reschedule") {
        if (JSON.stringify(schedule) === JSON.stringify(journey.schedule))
          throw new Error(
            "Edit at least one schedule preference before applying.",
          );
        await store.updateJourney(journey.id, { schedule });
      }
      await onDismiss();
    });
  return (
    <Card style={{ marginBottom: 10, backgroundColor: t.secondary }}>
      <View style={styles.row}>
        <Icon name="sparkles-outline" color={t.strong} />
        <Label style={{ flex: 1, fontFamily: "Nunito_800ExtraBold" }}>
          {suggestion.title}
        </Label>
      </View>
      <Label muted>{suggestion.explanation}</Label>
      {suggestion.kind === "recovery" ? (
        <Button
          label="Review recovery options"
          icon="leaf-outline"
          onPress={() => router.push(`/rescue/${journey.id}`)}
        />
      ) : suggestion.kind === "maintain" ? (
        <Button
          label="Keep this rhythm"
          icon="checkmark"
          onPress={() => task.run(onDismiss)}
        />
      ) : !review ? (
        <Button label="Review suggestion" onPress={() => setReview(true)} />
      ) : (
        <View style={{ gap: 8 }}>
          <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
            Review your change
          </Label>
          {suggestion.kind === "shorter" ? (
            <>
              <Label muted>
                Before: {journey.sessionMinutes} minutes per session
              </Label>
              <Field
                label="After: minutes per session"
                keyboardType="number-pad"
                value={minutes}
                onChangeText={setMinutes}
              />
              <Label muted style={{ fontSize: 13 }}>
                A smaller time commitment may mean reviewing your pace later.
                Your existing goal remains your reference point.
              </Label>
            </>
          ) : (
            <>
              <Label muted>
                Before: {journey.schedule.time} · {journey.schedule.timezone}
              </Label>
              <ScheduleEditor value={schedule} onChange={setSchedule} />
            </>
          )}
          <Button
            label="Confirm and apply change"
            loading={task.busy}
            onPress={apply}
          />
          <Button
            label="Keep editing later"
            variant="ghost"
            onPress={() => setReview(false)}
          />
          <Label muted style={{ fontSize: 12 }}>
            This change will appear in your plan history, where you can review
            and undo it while it is still the latest change.
          </Label>
        </View>
      )}
      <Button
        label="Dismiss suggestion"
        variant="ghost"
        disabled={task.busy}
        onPress={() => task.run(onDismiss)}
      />
      <ErrorText message={task.error} />
    </Card>
  );
}
