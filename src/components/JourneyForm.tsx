import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { router } from "expo-router";
import { draftStorage as Storage } from "../services/drafts";
import {
  Button,
  Card,
  Chip,
  ErrorText,
  Field,
  Icon,
  Label,
  Progress,
  Screen,
  Section,
  styles,
  Title,
  useTask,
} from "./ui";
import { ScheduleEditor } from "./ScheduleEditor";
import { NumericField } from "./NumericField";
import { categoryIcons } from "./journey";
import { useDaywriteStore } from "../store/useDaywriteStore";
import {
  defaultSchedule,
  localDate,
  addDays,
  sessionOverlaps,
} from "../core/schedule";
import { createJourney, progress } from "../core/engine";
import { JourneyInputSchema, PlanSchema } from "../core/schema";
import type { Plan } from "../core/schema";
import type { Category, JourneyInput } from "../core/types";
import { useTheme } from "../theme/useTheme";
import { GatewayPlanSchema, planWithFallback } from "../core/planning";
import { invokeAuthenticated } from "../services/api";
import { analyticsService } from "../services/analytics";
import { formatNumber, sessionTarget, usesWholeUnits } from "../core/measurement";
import { OverlapWarning, SetupHelp } from "./SetupDetails";
import { GoalIntake } from "./GoalIntake";

const categories: Category[] = [
  "fitness",
  "learning",
  "reading",
  "creativity",
  "career",
  "personal",
  "custom",
];
const suggestions: Record<
  Category,
  { title: string; unit: string; target: number }
> = {
  fitness: { title: "Run my first 100 kilometers", unit: "km", target: 100 },
  learning: { title: "Complete my course", unit: "lessons", target: 40 },
  reading: { title: "Read 12 books this year", unit: "books", target: 12 },
  creativity: { title: "Write my first book", unit: "words", target: 50000 },
  career: { title: "Build my portfolio", unit: "projects", target: 4 },
  personal: { title: "Make room for reflection", unit: "sessions", target: 30 },
  custom: { title: "My meaningful goal", unit: "steps", target: 20 },
};
export function JourneyForm({ onboarding = false }: { onboarding?: boolean }) {
  useEffect(() => {
    if (onboarding) analyticsService.capture("onboarding_started");
  }, [onboarding]);
  const store = useDaywriteStore();
  const t = useTheme();
  const [step, setStep] = useState(onboarding ? 0 : 1);
  const [plan, setPlan] = useState<Plan | null>(null);
  const task = useTask();
  const [name, setName] = useState(store.data.preferences.displayName);
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState<JourneyInput>({
    title: "",
    description: "",
    category: "reading",
    targetValue: 12,
    currentValue: 0,
    unit: "books",
    measurement: "quantity",
    difficulty: "balanced",
    startDate: localDate(),
    targetDate: addDays(localDate(), 90),
    sessionMinutes: 20,
    schedule: defaultSchedule(),
  });
  const draftKey = `daywrite.draft.${store.data.ownerId}`;
  useEffect(() => {
    let mounted = true;
    void Storage.getItem(draftKey).then((raw) => {
      if (raw && mounted) {
        try {
          const draft = JSON.parse(raw) as {
            input: JourneyInput;
            step: number;
            name: string;
            plan?: unknown;
          };
          if (draft.input && typeof draft.step === "number") {
            setInput(draft.input);
            const restoredPlan = PlanSchema.safeParse(draft.plan);
            const usable = restoredPlan.success && (!usesWholeUnits(draft.input) ||
              (restoredPlan.data.milestones.every((m) => Number.isInteger(m.targetValue)) &&
                restoredPlan.data.missions.every((m) => Number.isInteger(m.quantity))));
            if (usable) setPlan(restoredPlan.data);
            setStep(
              Math.min(
                usable ? 4 : 3,
                Math.max(onboarding ? 0 : 1, draft.step),
              ),
            );
            setName(draft.name ?? "");
          }
        } catch {
          /* Ignore only an invalid draft; saved journeys are separate. */
        }
      }
      if (mounted) setLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, [draftKey, onboarding]);
  useEffect(() => {
    if (loaded)
      void Storage.setItem(
        draftKey,
        JSON.stringify({ input, step, name, plan }),
      ).catch(() => {});
  }, [input, step, name, plan, draftKey, loaded]);
  const patch = (p: Partial<JourneyInput>) => {
    setInput({ ...input, ...p });
    setPlan(null);
  };
  const generate = () =>
    task.run(async () => {
      const valid = JourneyInputSchema.parse(input);
      const journey = createJourney(valid, store.data.ownerId);
      const result = await planWithFallback(
        journey,
        process.env.EXPO_PUBLIC_AI_MODE === "remote"
          ? (request) =>
              invokeAuthenticated(
                "plan-journey",
                request,
                GatewayPlanSchema,
                store.data.ownerId,
              )
          : undefined,
      );
      setPlan(result.plan);
      setStep(4);
      if (result.fallback)
        task.setError(
          "Cloud planning is unavailable. A validated, offline rule-based plan is ready below.",
        );
    });
  const save = () =>
    task.run(async () => {
      const owner = store.data.ownerId;
      if (
        !useDaywriteStore.getState().ready ||
        useDaywriteStore.getState().data.ownerId !== owner
      )
        throw new Error(
          "Your account changed. Create the journey in the current account.",
        );
      await store.createJourney(input, plan ?? undefined);
      if (useDaywriteStore.getState().data.ownerId !== owner) return;
      await store.updatePreferences({
        onboarded: true,
        displayName: name.trim(),
      });
      await Storage.removeItem(draftKey);
      router.replace("/(tabs)");
    }, "Journey created");
  const scheduleConflicts = useMemo(() => {
    if (!plan) return [];
    const valid = JourneyInputSchema.safeParse(input);
    if (!valid.success) return [];
    const preview = createJourney(valid.data, store.data.ownerId);
    const combined = [...store.data.journeys, preview];
    const seen = new Set<string>();
    return plan.missions.flatMap((mission) =>
      sessionOverlaps(combined, mission.date, preview.schedule.timezone).flatMap(([a, b]) => {
        if (a.id !== preview.id && b.id !== preview.id) return [];
        const [own, other] = a.id === preview.id ? [a, b] : [b, a];
        const key = `${own.start}:${other.id}:${other.start}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [[
          { ...own, title: preview.title },
          { ...other, title: combined.find((j) => j.id === other.id)?.title ?? "Another journey" },
        ] as const];
      }),
    ).map(([a, b]): [typeof a, typeof b] => [a, b]);
  }, [input, plan, store.data.journeys, store.data.ownerId]);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Screen
        back={!onboarding}
        title={onboarding ? undefined : "A new beginning"}
      >
        <View
          style={[
            styles.row,
            { justifyContent: "space-between", marginBottom: 20 },
          ]}
        >
          <Label style={[styles.eyebrow, { color: t.strong }]}>
            DAYWRITE · ONE DAY CLOSER
          </Label>
          {onboarding && (
            <Button
              label="Explore first"
              variant="ghost"
              onPress={async () => {
                await store.updatePreferences({ onboarded: true });
                router.replace("/(tabs)");
              }}
            />
          )}
        </View>
        <Progress value={(step / 4) * 100} />
        <Label muted style={{ fontSize: 12, marginTop: 8, marginBottom: 20 }}>
          {step === 0
            ? "Welcome to your next chapter"
            : `Step ${step} of 4 · ${["", "Your intention", "Define success", "Find your rhythm", "Your personal plan"][step]}`}
        </Label>
        {step === 0 && (
          <View style={{ gap: 20 }}>
            <View
              style={{
                alignSelf: "center",
                width: 160,
                height: 160,
                borderRadius: 60,
                backgroundColor: t.secondary,
                alignItems: "center",
                justifyContent: "center",
                marginVertical: 20,
              }}
            >
              <Icon name="leaf-outline" size={85} color={t.strong} />
            </View>
            <Title>Every big goal starts with one small step.</Title>
            <Label muted>
              Turn something you care about into a realistic plan. Take
              meaningful steps, learn what works, and grow at your own pace.
            </Label>
            <Field
              label="What should we call you? (optional)"
              value={name}
              onChangeText={setName}
              maxLength={80}
            />
            <Button
              label="Let's take the first step"
              icon="arrow-forward"
              onPress={() => setStep(1)}
            />
            <Label muted style={{ fontSize: 12, textAlign: "center" }}>
              Free to begin. No account or subscription required.
            </Label>
          </View>
        )}
        {step === 1 && (
          <View style={{ gap: 14 }}>
            <Title>What are you working toward?</Title>
            <Label muted>Start with what you want to achieve. You can adjust the details next.</Label>
            <GoalIntake ownerId={store.data.ownerId} onPrefill={(draft) => {
              patch(draft);
              setStep(2);
            }} />
            <View style={styles.wrap}>
              {categories.map((category) => (
                <Chip
                  key={category}
                  label={category[0]!.toUpperCase() + category.slice(1)}
                  icon={categoryIcons[category]}
                  selected={input.category === category}
                  onPress={() => {
                    const suggestion = suggestions[category];
                    patch({
                      category,
                      title: suggestion.title,
                      unit: suggestion.unit,
                      targetValue: suggestion.target,
                      measurement: category === "fitness" ? "distance" : "quantity",
                    });
                  }}
                />
              ))}
            </View>
            <Field
              label="My goal"
              placeholder={suggestions[input.category].title}
              value={input.title}
              onChangeText={(title) => patch({ title })}
              maxLength={120}
            />
            <Field
              label="Why does this matter to you? (optional)"
              multiline
              numberOfLines={3}
              placeholder="A little reminder for your future self…"
              value={input.description}
              onChangeText={(description) => patch({ description })}
              maxLength={3000}
            />
            <Button
              label="Define my success"
              icon="arrow-forward"
              disabled={input.title.trim().length < 2}
              onPress={() => setStep(2)}
            />
          </View>
        )}
        {step === 2 && (
          <View style={{ gap: 8 }}>
            <Title>What does success look like?</Title>
            <Label muted>Choose what you want to count. These details are editable.</Label>
            <SetupHelp topic="How to measure progress">Use whole items for books or problems, time spent for minutes, distance for kilometers, or your own measure for something else.</SetupHelp>
            <View style={styles.wrap}>
              {(
                [
                  ["quantity", "Items"], ["duration", "Time spent"],
                  ["distance", "Distance"], ["completion", "Finish a goal"],
                  ["modules", "Parts or lessons"], ["frequency", "Times done"],
                  ["custom", "Something else"],
                ] as const
              ).map(([measurement, label]) => (
                <Chip
                  key={measurement}
                  label={label}
                  selected={input.measurement === measurement}
                  onPress={() => patch({ measurement })}
                />
              ))}
            </View>
            <NumericField
              label="How much do you want to finish?"
              value={input.targetValue}
              keyboardType="decimal-pad"
              onChangeValue={(targetValue) => patch({ targetValue })}
            />
            <Field
              label="What are you counting?"
              value={input.unit}
              onChangeText={(unit) => patch({ unit })}
              placeholder="books, minutes, km, lessons…"
              maxLength={40}
            />
            <NumericField
              label="How much have you already done?"
              value={input.currentValue}
              keyboardType="decimal-pad"
              onChangeValue={(currentValue) => patch({ currentValue })}
            />
            <Field
              label="Start date (YYYY-MM-DD)"
              value={input.startDate}
              onChangeText={(startDate) => patch({ startDate })}
            />
            <Field
              label="Target date (YYYY-MM-DD)"
              value={input.targetDate}
              onChangeText={(targetDate) => patch({ targetDate })}
            />
            <SetupHelp topic="Start and target dates">The start date is the first day you can work. The target date is when you want to finish. Both dates are included in scheduling.</SetupHelp>
            <Button label="Find my rhythm" onPress={() => setStep(3)} />
            <Button label="Back" variant="ghost" onPress={() => setStep(1)} />
          </View>
        )}
        {step === 3 && (
          <View style={{ gap: 8 }}>
            <Title>Make room for your goal.</Title>
            <Label muted>
              Choose how long you can spend at a time, then pick your available days.
            </Label>
            <SetupHelp topic="Session length">This is the time reserved on each scheduled day. Shorter sessions reduce the time commitment, not your overall goal.</SetupHelp>
            <View style={styles.wrap}>
              {[10, 20, 40].map((minutes) => (
                <Chip key={minutes} label={`${minutes} min`} selected={input.sessionMinutes === minutes}
                  onPress={() => patch({ sessionMinutes: minutes })} />
              ))}
            </View>
            <NumericField
              label="Minutes per session"
              value={input.sessionMinutes}
              keyboardType="number-pad"
              onChangeValue={(sessionMinutes) => patch({ sessionMinutes })}
            />
            <ScheduleEditor
              value={input.schedule}
              onChange={(schedule) => patch({ schedule })}
            />
            <Card style={{ marginVertical: 12, backgroundColor: t.secondary }}>
              <Label style={{ fontFamily: "Nunito_700Bold" }}>
                A thoughtful starting point
              </Label>
              <Label muted style={{ fontSize: 13 }}>
                {process.env.EXPO_PUBLIC_AI_MODE === "remote"
                  ? "Planning sends this goal, its measurement and your availability to the configured AI service through your private account. Journal notes are excluded. A validated offline plan remains available if cloud planning fails."
                  : "Your first plan uses transparent, deterministic rules and works offline. You can change any part of it."}
              </Label>
            </Card>
            <Button
              label="Build my plan"
              loading={task.busy}
              onPress={generate}
            />
            <Button label="Back" variant="ghost" onPress={() => setStep(2)} />
          </View>
        )}
        {step === 4 && plan && (
          <View style={{ gap: 12 }}>
            <View
              style={{
                alignSelf: "flex-start",
                padding: 12,
                borderRadius: 16,
                backgroundColor: t.primary,
              }}
            >
              <Icon name="sparkles-outline" color={t.onPrimary} size={30} />
            </View>
            <Title>Your journey is taking shape.</Title>
            <Label muted>{plan.summary}</Label>
            <Card style={{ marginTop: 8 }}>
              <Label
                style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 22 }}
              >
                {input.title}
              </Label>
              <Label muted>
                {formatNumber(input.currentValue)} → {formatNumber(input.targetValue)} {input.unit} · by{" "}
                {input.targetDate}
              </Label>
              <Progress
                value={progress({
                  currentValue: input.currentValue,
                  targetValue: input.targetValue,
                })}
              />
              <Button
                label="Edit goal and measurement"
                variant="ghost"
                onPress={() => setStep(2)}
              />
            </Card>
            <Section title="Meaningful milestones" />
            {plan.milestones.map((m, i) => (
              <Field
                key={m.id}
                label={`${i + 1}. Checkpoint at ${formatNumber(m.targetValue)} ${input.unit}`}
                value={m.title}
                onChangeText={(title) =>
                  setPlan({
                    ...plan,
                    milestones: plan.milestones.map((x) =>
                      x.id === m.id ? { ...x, title } : x,
                    ),
                  })
                }
              />
            ))}
            <Section title="First session preview" />
            <OverlapWarning overlaps={scheduleConflicts} timezone={input.schedule.timezone} onEdit={() => setStep(3)} />
            {plan.missions[0] && (
              <Card style={{ gap: 8 }}>
                <Label>{plan.missions[0].date} · {input.schedule.time} · {plan.missions[0].minutes} min</Label>
                <Label>{sessionTarget(input, plan.missions[0].quantity)}</Label>
                <Label muted>This is your first calendar session. As you go, upcoming sessions appear in your calendar.</Label>
              </Card>
            )}
            {!plan.missions.length && (
              <Label muted>
                No sessions fit this date range. Edit your schedule or deadline
                before starting.
              </Label>
            )}
            <Button
              label="Edit schedule"
              variant="secondary"
              onPress={() => setStep(3)}
            />
            <Button
              label="Start my journey"
              icon="arrow-forward"
              loading={task.busy}
              onPress={save}
            />
            <Label muted style={{ fontSize: 12, textAlign: "center" }}>
              {plan.source === "remote"
                ? "AI-assisted plan · validated"
                : "Rule-based planning"}{" "}
              · saved on this device · no paywall
            </Label>
          </View>
        )}
        <ErrorText message={task.error} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
