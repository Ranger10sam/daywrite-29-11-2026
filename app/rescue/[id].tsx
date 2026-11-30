import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { rescueOptions } from "../../src/core/engine";
import { localDate } from "../../src/core/schedule";
import type { RescueKind } from "../../src/core/types";
import {
  Button,
  Card,
  Empty,
  ErrorText,
  Icon,
  Label,
  Screen,
  Section,
  Title,
  useTask,
} from "../../src/components/ui";
import { useTheme } from "../../src/theme/useTheme";
import { analyticsService } from "../../src/services/analytics";

export default function Rescue() {
  useEffect(() => {
    analyticsService.capture("rescue_mode_opened");
  }, []);
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useDaywriteStore();
  const journey = store.data.journeys.find((j) => j.id === id);
  const [selected, setSelected] = useState<RescueKind>("lighter");
  const task = useTask();
  const t = useTheme();
  if (!journey)
    return (
      <Screen back>
        <Empty
          title="Choose a journey"
          description="Open Rescue Mode from one of your journeys."
        />
      </Screen>
    );
  const options = rescueOptions(
    journey,
    localDate(new Date(), journey.schedule.timezone),
    store.data.missions,
  );
  const choice = options.find((o) => o.kind === selected)!;
  const revisions = store.data.revisions
    .filter(
      (r) =>
        r.journeyId === id &&
        r.kind !== "edit" &&
        !r.kind.startsWith("revert:"),
    )
    .map((r) => ({
      ...r,
      revertedAt: store.data.revisions.find((x) => x.kind === `revert:${r.id}`)
        ?.createdAt,
    }))
    .slice()
    .reverse();
  return (
    <Screen back title="A gentler way forward">
      <Icon name="heart-outline" color={t.strong} size={42} />
      <Title small>Progress doesn’t disappear when life happens.</Title>
      <Label muted style={{ marginTop: 8 }}>
        Let’s find a plan that fits right now. Your goal and completed work stay
        yours.
      </Label>
      <Section title="What would help?" />
      {options.map((option) => (
        <Card
          key={option.kind}
          onPress={() => setSelected(option.kind)}
          style={{
            marginBottom: 10,
            borderColor: selected === option.kind ? t.strong : t.border,
            borderWidth: selected === option.kind ? 2 : 1,
          }}
        >
          <Label style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18 }}>
            {selected === option.kind ? "✓  " : ""}
            {option.title}
          </Label>
          <Label muted style={{ fontSize: 13 }}>
            {option.explanation}
          </Label>
        </Card>
      ))}
      <Section title="Review the change" />
      <Card style={{ gap: 14 }}>
        <Label muted>Current plan</Label>
        <Label>{choice.before}</Label>
        <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
          Proposed plan
        </Label>
        <Label>{choice.after}</Label>
        <Label muted style={{ fontSize: 12 }}>
          {choice.feasible
            ? "This change is available. Estimated pacing depends on the time and work you actually record."
            : "This option cannot fit your remaining work as proposed. Try another option."}
        </Label>
        <Button
          label="Accept this plan change"
          disabled={!choice.feasible}
          loading={task.busy}
          onPress={() =>
            task.run(() => store.acceptRescue(id, selected), "Plan updated").then(() => {})
          }
        />
      </Card>
      <ErrorText message={task.error} />
      {revisions.length > 0 && (
        <>
          <Section title="Your plan history" />
          {revisions.map((rev) => (
            <Card key={rev.id} style={{ marginBottom: 10 }}>
              <Label style={{ fontFamily: "Nunito_700Bold" }}>
                {rev.kind} · {new Date(rev.createdAt).toLocaleDateString()}
              </Label>
              <Label muted>
                {rev.revertedAt
                  ? "Reverted — progress preserved"
                  : "Accepted by you"}
              </Label>
              {!rev.revertedAt && (
                <Button
                  label="Undo this change"
                  variant="secondary"
                  onPress={() =>
                    task.run(() => store.revertRevision(rev.id), "Plan change undone").then(() => {})
                  }
                />
              )}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
