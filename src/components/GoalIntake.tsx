import { useState } from "react";
import { z } from "zod";
import {
  JourneyInputSchema,
  JourneyFieldsSchema,
  ScheduleSchema,
} from "../core/schema";
import { defaultSchedule, localDate } from "../core/schedule";
import type { JourneyInput } from "../core/types";
import { invokeAuthenticated } from "../services/api";
import { Button, ErrorText, Field, Label, useTask } from "./ui";
import { SetupDialog } from "./SetupDetails";

const draftSchema = JourneyFieldsSchema.omit({
  difficulty: true,
  schedule: true,
  sessionQuantity: true,
}).extend({
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  time: ScheduleSchema.shape.time,
});

const questions = [
  ["What do you want to achieve?", "I want to solve 2 coding problems."],
  [
    "When do you want to start and finish? Have you done any already?",
    "Start today, finish by next Friday. I haven't started.",
  ],
  [
    "When can you work on it, and for how long?",
    "Weekdays at 6 pm for 20 minutes.",
  ],
] as const;

export function GoalIntake({
  ownerId,
  onPrefill,
}: {
  ownerId: string;
  onPrefill: (draft: JourneyInput) => void;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState(["", "", ""]);
  const task = useTask();
  if (process.env.EXPO_PUBLIC_AI_MODE !== "remote") return null;
  const question = questions[step]!;
  const buildDraft = () =>
    task.run(async () => {
      const schedule = defaultSchedule();
      const today = localDate(new Date(), schedule.timezone);
      const result = await invokeAuthenticated(
        "plan-journey",
        {
          kind: "goal-intake",
          goal: answers[0],
          deadline: answers[1],
          availability: answers[2],
          today,
        },
        draftSchema,
        ownerId,
      );
      const { weekdays, time, ...fields } = result;
      const draft = JourneyInputSchema.parse({
        ...fields,
        difficulty: "balanced",
        schedule: {
          ...schedule,
          kind: "weekdays",
          weekdays: [...new Set(weekdays)],
          time,
          restDays: [],
        },
      });
      onPrefill(draft);
      setOpen(false);
    });
  return (
    <>
      <Button
        label="Describe my goal with AI"
        icon="sparkles-outline"
        variant="secondary"
        onPress={() => setOpen(true)}
      />
      {open && (
        <SetupDialog
          title="Describe your goal"
          onClose={() => {
            if (!task.busy) setOpen(false);
          }}
        >
          <Label muted>
            Question {step + 1} of {questions.length}. Your answers will be sent
            to the configured AI service when you choose Create draft. You’ll
            review all values before saving.
          </Label>
          <Field
            label={question[0]}
            placeholder={question[1]}
            multiline
            maxLength={700}
            value={answers[step] ?? ""}
            editable={!task.busy}
            onChangeText={(text) =>
              setAnswers(
                answers.map((answer, i) => (i === step ? text : answer)),
              )
            }
          />
          <Button
            label={
              step === questions.length - 1 ? "Create draft" : "Next question"
            }
            disabled={!answers[step]?.trim()}
            loading={task.busy}
            onPress={
              step === questions.length - 1
                ? buildDraft
                : () => setStep(step + 1)
            }
          />
          {step > 0 && (
            <Button
              label="Previous question"
              variant="ghost"
              disabled={task.busy}
              onPress={() => setStep(step - 1)}
            />
          )}
          <ErrorText message={task.error} />
        </SetupDialog>
      )}
    </>
  );
}
