import { Fragment, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import {
  Button,
  Empty,
  ErrorText,
  Field,
  Label,
  Screen,
  Section,
  useTask,
} from "../../src/components/ui";
import { ScheduleEditor } from "../../src/components/ScheduleEditor";
import { usePersistentDraft } from "../../src/hooks/usePersistentDraft";
import { z } from "zod";
import { MilestoneSchema, ScheduleSchema } from "../../src/core/schema";

const EditDraftSchema = z.object({
  title: z.string(),
  description: z.string(),
  unit: z.string(),
  target: z.string(),
  deadline: z.string(),
  minutes: z.string(),
  schedule: ScheduleSchema.optional(),
  milestones: z.array(MilestoneSchema),
});

export default function EditJourney() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useDaywriteStore();
  const journey = store.data.journeys.find((j) => j.id === id);
  const [draft, setDraft, clearDraft, draftError] = usePersistentDraft(
    `journey-edit:${store.data.ownerId}:${id}`,
    {
      title: journey?.title ?? "",
      description: journey?.description ?? "",
      unit: journey?.unit ?? "",
      target: String(journey?.targetValue ?? 1),
      deadline: journey?.targetDate ?? "",
      minutes: String(journey?.sessionMinutes ?? 20),
      schedule: journey?.schedule,
      milestones: journey?.milestones ?? [],
    },
    (value): value is z.infer<typeof EditDraftSchema> =>
      EditDraftSchema.safeParse(value).success,
  );
  const {
    title,
    description,
    unit,
    target,
    deadline,
    minutes,
    schedule,
    milestones,
  } = draft;
  const patch = (value: Partial<typeof draft>) => {
    setDraft((current) => ({ ...current, ...value }));
    setSaved(false);
  };
  const setTitle = (title: string) => patch({ title });
  const setDescription = (description: string) => patch({ description });
  const setUnit = (unit: string) => patch({ unit });
  const setTarget = (target: string) => patch({ target });
  const setDeadline = (deadline: string) => patch({ deadline });
  const setMinutes = (minutes: string) => patch({ minutes });
  const setSchedule = (schedule: NonNullable<typeof draft.schedule>) =>
    patch({ schedule });
  const setMilestones = (milestones: typeof draft.milestones) =>
    patch({ milestones });
  const [saved, setSaved] = useState(false);
  const task = useTask();
  if (!journey || !schedule)
    return (
      <Screen back>
        <Empty
          title="Journey unavailable"
          description="Choose a saved journey to edit."
        />
      </Screen>
    );
  return (
    <Screen
      back
      title="Make the plan yours"
      subtitle="Unapplied edits stay in a private draft on this device."
    >
      <Field label="Journey title" value={title} onChangeText={setTitle} />
      <Field
        label="Why it matters"
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <Field
        label="Target amount"
        keyboardType="decimal-pad"
        value={target}
        onChangeText={setTarget}
      />
      <Field label="Measurement unit" value={unit} onChangeText={setUnit} />
      <Field
        label="Target date (YYYY-MM-DD)"
        value={deadline}
        onChangeText={setDeadline}
      />
      <Field
        label="Minutes per session"
        value={minutes}
        keyboardType="number-pad"
        onChangeText={setMinutes}
      />
      <ScheduleEditor value={schedule} onChange={setSchedule} />
      <Section title="Your milestone measures" />
      {milestones.map((m) => (
        <Fragment key={m.id}>
          <Field
            key={`${m.id}-title`}
            label="Milestone title"
            value={m.title}
            onChangeText={(value) =>
              setMilestones(
                milestones.map((x) =>
                  x.id === m.id ? { ...x, title: value } : x,
                ),
              )
            }
          />
          <Field
            key={`${m.id}-target`}
            label={`Target (${unit})`}
            keyboardType="decimal-pad"
            value={String(m.targetValue)}
            onChangeText={(value) =>
              setMilestones(
                milestones.map((x) =>
                  x.id === m.id ? { ...x, targetValue: Number(value) } : x,
                ),
              )
            }
          />
          <Field
            key={`${m.id}-weight`}
            label="Relative milestone weight"
            keyboardType="decimal-pad"
            value={String(m.weight)}
            onChangeText={(value) =>
              setMilestones(
                milestones.map((x) =>
                  x.id === m.id ? { ...x, weight: Number(value) } : x,
                ),
              )
            }
          />
        </Fragment>
      ))}
      <ErrorText message={task.error || draftError} />
      {saved && <Label>Changes saved. Your completed work is kept.</Label>}
      <Button
        label="Save and apply changes"
        loading={task.busy}
        onPress={() =>
          task
            .run(async () => {
              await store.updateJourney(id, {
                title,
                description,
                unit,
                targetValue: Number(target),
                targetDate: deadline,
                sessionMinutes: Number(minutes),
                schedule,
                milestones,
              });
              await clearDraft();
              setSaved(true);
            })
            .then(() => {})
        }
      />
    </Screen>
  );
}
