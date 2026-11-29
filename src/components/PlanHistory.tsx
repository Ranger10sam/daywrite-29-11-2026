import { useState } from "react";
import { View } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import type { Journey, PlanRevision } from "../core/types";
import { plannedSessionQuantity } from "../core/engine";
import { Button, Card, ErrorText, Label, Section, useTask } from "./ui";

const labels: Record<string, string> = {
  extend: "More time for your goal",
  gradual: "A gradual recovery plan",
  lighter: "Lighter sessions",
  rebuild: "A fresh weekly rhythm",
  pause: "Journey paused",
  edit: "Plan updated",
};
function changes(before: Journey, after: Journey) {
  const rows: string[] = [];
  if (before.sessionQuantity !== after.sessionQuantity)
    rows.push(
      `Assigned work: ${Number(plannedSessionQuantity(before).toFixed(3))} → ${Number(plannedSessionQuantity(after).toFixed(3))} ${after.unit}/session`,
    );
  if (before.title !== after.title)
    rows.push(`Goal: ${before.title} → ${after.title}`);
  if (before.targetDate !== after.targetDate)
    rows.push(`Deadline: ${before.targetDate} → ${after.targetDate}`);
  if (before.sessionMinutes !== after.sessionMinutes)
    rows.push(
      `Session length: ${before.sessionMinutes} → ${after.sessionMinutes} minutes`,
    );
  if (before.status !== after.status)
    rows.push(`Status: ${before.status} → ${after.status}`);
  if (before.targetValue !== after.targetValue || before.unit !== after.unit)
    rows.push(
      `Target: ${before.targetValue} ${before.unit} → ${after.targetValue} ${after.unit}`,
    );
  if (JSON.stringify(before.schedule) !== JSON.stringify(after.schedule))
    rows.push(
      `Schedule: ${before.schedule.kind} at ${before.schedule.time} → ${after.schedule.kind} at ${after.schedule.time}`,
    );
  if (before.difficulty !== after.difficulty)
    rows.push(`Pace: ${before.difficulty} → ${after.difficulty}`);
  return rows.length ? rows : ["Your plan details were updated."];
}
export function PlanHistory({ journeyId }: { journeyId: string }) {
  const { data } = useDaywriteStore();
  const [expanded, setExpanded] = useState(false);
  const revisions = data.revisions
    .filter((r) => r.journeyId === journeyId)
    .slice()
    .reverse();
  const journey = data.journeys.find((j) => j.id === journeyId);
  if (!journey || !revisions.length) return null;
  return (
    <>
      <Section title="Your plan, over time" />
      {(expanded ? revisions : revisions.slice(0, 3)).map((revision) => (
        <HistoryRow
          key={revision.id}
          revision={revision}
          current={journey}
          reverted={data.revisions.some(
            (r) => r.kind === `revert:${revision.id}`,
          )}
        />
      ))}
      {revisions.length > 3 && (
        <Button
          label={
            expanded
              ? "Show recent changes"
              : `Review all ${revisions.length} changes`
          }
          variant="ghost"
          onPress={() => setExpanded(!expanded)}
        />
      )}
    </>
  );
}
function HistoryRow({
  revision,
  current,
  reverted,
}: {
  revision: PlanRevision;
  current: Journey;
  reverted: boolean;
}) {
  const revert = useDaywriteStore((s) => s.revertRevision);
  const update = useDaywriteStore((s) => s.updateJourney);
  const task = useTask();
  const [review, setReview] = useState(false);
  const [restoreWorkload, setRestoreWorkload] = useState(false);
  const isUndo = revision.kind.startsWith("revert:");
  const canUndo =
    !isUndo && !reverted && current.version === revision.after.version;
  const canRestoreWorkload =
    !isUndo &&
    !reverted &&
    !canUndo &&
    current.sessionQuantity === revision.after.sessionQuantity &&
    current.sessionMinutes === revision.after.sessionMinutes &&
    (revision.before.sessionQuantity !== revision.after.sessionQuantity ||
      revision.before.sessionMinutes !== revision.after.sessionMinutes);
  return (
    <Card style={{ marginBottom: 10, padding: 16 }}>
      <Label muted style={{ fontSize: 12 }}>
        {new Date(revision.createdAt).toLocaleString()}
      </Label>
      <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
        {isUndo
          ? "Previous plan restored"
          : (labels[revision.kind] ?? "Plan change")}
      </Label>
      {changes(revision.before, revision.after).map((change) => (
        <Label muted key={change} style={{ fontSize: 13 }}>
          {change}
        </Label>
      ))}
      {reverted && (
        <Label muted style={{ fontSize: 12 }}>
          This change was undone.
        </Label>
      )}
      {canUndo &&
        (!review ? (
          <Button
            label="Review undo"
            variant="ghost"
            onPress={() => setReview(true)}
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Label>Restore the plan shown before this change?</Label>
            <Label muted style={{ fontSize: 13 }}>
              The completed work recorded in this journey is preserved.
            </Label>
            <Button
              label="Confirm undo"
              loading={task.busy}
              onPress={() => task.run(() => revert(revision.id))}
            />
            <Button
              label="Keep current plan"
              variant="ghost"
              onPress={() => setReview(false)}
            />
          </View>
        ))}
      {!canUndo && !reverted && !isUndo && (
        <Label muted style={{ fontSize: 12 }}>
          Newer activity is recorded. Review this history and edit the current
          plan to make another change.
        </Label>
      )}
      {canRestoreWorkload &&
        (!restoreWorkload ? (
          <Button
            label="Review restoring previous session workload"
            variant="ghost"
            onPress={() => setRestoreWorkload(true)}
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Label>
              Restore{" "}
              {Number(plannedSessionQuantity(revision.before).toFixed(3))}{" "}
              {current.unit} and {revision.before.sessionMinutes} minutes per
              session?
            </Label>
            <Label muted style={{ fontSize: 13 }}>
              This creates a new plan change. Your current progress, deadline
              and schedule are preserved.
            </Label>
            <Button
              label="Confirm session workload"
              loading={task.busy}
              onPress={() =>
                task.run(() =>
                  update(current.id, {
                    sessionQuantity: revision.before.sessionQuantity,
                    sessionMinutes: revision.before.sessionMinutes,
                  }),
                )
              }
            />
            <Button
              label="Keep current workload"
              variant="ghost"
              onPress={() => setRestoreWorkload(false)}
            />
          </View>
        ))}
      <ErrorText message={task.error} />
    </Card>
  );
}
