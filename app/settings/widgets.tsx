import {
  Button,
  Card,
  Icon,
  Label,
  Screen,
  Section,
  useTask,
  ErrorText,
  Chip,
} from "../../src/components/ui";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import {
  buildWidgetSnapshot,
  updateWidgetSnapshot,
} from "../../src/services/widgets";
export default function Widgets() {
  const { data, entitlement } = useDaywriteStore();
  const task = useTask();
  return (
    <Screen
      back
      title="A small window to your goals"
      subtitle="Daywrite widgets for your Android home screen."
    >
      {[
        ["Today’s Mission", "Your next step, without opening the app."],
        [
          "Journey Progress",
          "Your selected goal, measured progress and next milestone.",
        ],
        ["Daily Overview", "Scheduled, completed and remaining sessions."],
        [
          "Pro Compact",
          "A compact lavender layout for verified Pro subscribers.",
        ],
      ].map(([title, description]) => (
        <Card key={title} style={{ marginBottom: 12 }}>
          <Icon name="grid-outline" />
          <Label style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 19 }}>
            {title}
          </Label>
          <Label muted>{description}</Label>
        </Card>
      ))}
      <Section title="Add a widget" />
      <Label>Journey shown in your progress widget</Label>
      <Chip
        label="First active journey"
        selected={!data.preferences.widgetJourneyId}
        onPress={() =>
          void useDaywriteStore
            .getState()
            .updatePreferences({ widgetJourneyId: null })
        }
      />
      {data.journeys
        .filter((j) => j.status === "active")
        .map((j) => (
          <Chip
            key={j.id}
            label={j.title}
            selected={data.preferences.widgetJourneyId === j.id}
            onPress={() =>
              void useDaywriteStore
                .getState()
                .updatePreferences({ widgetJourneyId: j.id })
            }
          />
        ))}
      <Label>
        Long-press an empty area on your Android home screen, open Widgets, and
        choose Daywrite.
      </Label>
      <Label muted style={{ marginVertical: 12 }}>
        Widgets update from a private persisted snapshot after app changes, date
        changes and Android’s periodic updates. Android may delay refreshes.
        Cached sessions cover the generated plan horizon; open Daywrite
        periodically to refresh future sessions. Tap a widget to open its
        related screen.
      </Label>
      <Button
        label="Refresh widget snapshot"
        variant="secondary"
        onPress={() =>
          task.run(async () => {
            const updated = await updateWidgetSnapshot(
              buildWidgetSnapshot(
                data.journeys,
                data.missions,
                entitlement,
                data.preferences.timezone,
                data.preferences.widgetJourneyId ?? undefined,
              ),
            );
            if (!updated)
              throw new Error(
                "Widgets require an Android development or release build.",
              );
          })
        }
      />
      <ErrorText message={task.error} />
    </Screen>
  );
}
