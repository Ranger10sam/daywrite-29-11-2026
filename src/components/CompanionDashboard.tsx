import { useTheme } from "../theme/useTheme";
import { CompanionPatterns } from "./CompanionPatterns";
import { ConversationCanvas, ThinkingGlow } from "./ConversationCanvas";
import { useEffect, useState, useMemo, useCallback } from "react";
import { ZodError } from "zod";
import {
  View,
  AppState,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  Button,
  Card,
  Chip,
  ErrorText,
  Field,
  Label,
  Progress,
  Screen,
  Section,
  Title,
} from "./ui";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { usePersistentDraft } from "../hooks/usePersistentDraft";
import { localDate } from "../core/schedule";
import { uuid } from "../core/engine";
import {
  emptyCompanion,
  RoadmapNodeSchema,
  type Operation,
  type Proposal,
  type RoadmapNode,
  type Companion,
} from "../core/companion-schema";
import {
  applyProposal,
  companionInsights,
  habitPeriod,
  isUnavailable,
  liveActivities,
  nextSteps,
  nodeComplete,
  nodePercent,
  nodeValue,
  coachingMessage,
} from "../core/companion";
import { makeProposal } from "../core/companion-intake";
import {
  interpretUpdate,
  syncCompanion,
  readCloudCompanion,
} from "../services/companion";
import { cancelVoice } from "../services/voice";

type Page =
  "Today" | "Roadmap" | "Tell Daywrite" | "Habits" | "Insights" | "Preferences";
const row = {
  flexDirection: "row" as const,
  flexWrap: "wrap" as const,
  gap: 8,
  marginVertical: 8,
};
const message = (e: unknown) =>
  e instanceof ZodError
    ? "Some details are incomplete or invalid. Check the amounts, dates and required fields before saving."
    : e instanceof Error
      ? e.message
      : "This update could not be saved. Your existing progress is safe.";

export function CompanionDashboard({ initial = "Today" }: { initial?: Page }) {
  const ownerId = useDaywriteStore((s) => s.data.ownerId);
  return <CompanionContent key={ownerId} initial={initial} />;
}
function CompanionContent({ initial }: { initial: Page }) {
  const { data, confirmProposal, undoProposal, replaceCompanionSync } =
    useDaywriteStore();
  const c = data.companion ?? emptyCompanion();
  const today = localDate(new Date(), data.preferences.timezone);
  const settingNames = {
    personalize: "Personalized suggestions",
    useCheckIns: "Use check-in availability",
    shareCheckInsWithAI: "Include check-in history with AI",
    retainTranscript: "Keep submitted transcripts",
  };
  const [page, setPage] = useState<Page>(initial);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatStep, setChatStep] = useState<"chat" | "review">("chat");
  const t = useTheme();
  const openConversation = () => {
    setChatStep("chat");
    setChatOpen(true);
  };
  useFocusEffect(
    useCallback(() => {
      setPage(initial);
      return () => {
        setChatOpen(false);
        void cancelVoice();
      };
    }, [initial]),
  );
  const [draft, setDraft, clearDraft, draftError] = usePersistentDraft(
    `companion-capture:${data.ownerId}`,
    { text: "" },
    (v): v is { text: string } =>
      !!v && typeof v === "object" && "text" in v && typeof v.text === "string",
  );
  const [selected, setSelected] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [, setRecording] = useState(false);
  const [conversationDraft, setConversationDraft] = usePersistentDraft(
    `companion-chat:${data.ownerId}`,
    { turns: [] as { role: string; text: string }[] },
    (value): value is { turns: { role: string; text: string }[] } =>
      !!value &&
      typeof value === "object" &&
      "turns" in value &&
      Array.isArray(value.turns) &&
      value.turns.every(
        (t) => t && typeof t.role === "string" && typeof t.text === "string",
      ),
  );
  const conversation = conversationDraft.turns;
  const setConversation = (turns: { role: string; text: string }[]) =>
    setConversationDraft({ turns });
  const [editDetails, setEditDetails] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [goalFilter, setGoalFilter] = useState("Journeys");

  const [manual, setManual] = useState<
    "goal" | "activity" | "habit" | "checkin" | "break" | null
  >(null);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [baseline, setBaseline] = useState("0");
  const [metric, setMetric] = useState<RoadmapNode["metric"]>("position");
  const [unit, setUnit] = useState("pages");
  const [kind, setKind] = useState<RoadmapNode["kind"]>("goal");
  const [parent, setParent] = useState("");
  const [deadline, setDeadline] = useState("");
  const [fixed, setFixed] = useState(false);
  const [decrease, setDecrease] = useState(false);
  const [amount, setAmount] = useState("");
  const [minutes, setMinutes] = useState("");
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<
    "delta" | "absolute" | "reread" | "observation" | "complete"
  >("delta");
  const [correction, setCorrection] = useState("");
  const [habitIds, setHabitIds] = useState<string[]>([]);
  const [habitFrequency, setHabitFrequency] = useState<
    "daily" | "weekdays" | "weekly"
  >("weekly");
  const [times, setTimes] = useState("3");
  const [minimum, setMinimum] = useState("1");
  const [weekdays, setWeekdays] = useState([1, 2, 3, 4, 5]);
  const [mood, setMood] = useState<"low" | "okay" | "good" | undefined>();
  const [energy, setEnergy] = useState<"low" | "medium" | "high" | undefined>();
  const [available, setAvailable] = useState("");
  const [note, setNote] = useState("");
  const [end, setEnd] = useState("");
  const [ongoing, setOngoing] = useState(false);
  const [cloud, setCloud] = useState<{
    version: number;
    workspace: Companion | null;
  } | null>(null);
  const [budget, setBudget] = useState(String(c.settings.dailyMinutes));
  useEffect(() => {
    return () => {
      void cancelVoice();
    };
  }, []);
  useFocusEffect(
    useCallback(
      () => () => {
        void cancelVoice();
      },
      [],
    ),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        void cancelVoice();
        setRecording(false);
      }
    });
    return () => sub.remove();
  }, []);
  const existingMinutes = data.missions
    .filter(
      (m) =>
        m.date === today &&
        !["completed", "skipped", "rescheduled"].includes(m.status) &&
        data.journeys.some(
          (j) => j.id === m.journeyId && j.status === "active",
        ),
    )
    .reduce((s, m) => s + m.minutes, 0);
  const plan = useMemo(
    () => nextSteps(c, today, existingMinutes),
    [c, today, existingMinutes],
  );
  const insights = useMemo(() => companionInsights(c, today), [c, today]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const review = (operations: Operation[], summary: string) => {
    const p = makeProposal(c, data.ownerId, operations, summary);
    setProposal(p);
    setManual(null);
    setChatStep("review");
    setChatOpen(true);
    setError("");
  };
  const editReviewed = (index: number, op: Operation) =>
    setProposal((current) =>
      current
        ? {
            ...current,
            operations: current.operations.map((item, i) =>
              i === index ? op : item,
            ),
          }
        : null,
    );
  const node = c.nodes.find((n) => n.id === selected);
  const choices = (
    label: string,
    values: readonly string[],
    current: string | undefined,
    change: (v: string) => void,
  ) => (
    <View>
      <Label>{label}</Label>
      <View style={row}>
        {values.map((value) => (
          <Chip
            key={value}
            label={value}
            selected={current === value}
            onPress={() => change(value)}
          />
        ))}
      </View>
    </View>
  );
  const pickNode = (
    value: string,
    change: (id: string) => void,
    includeNone = false,
  ) => (
    <View style={row}>
      {includeNone && (
        <Chip
          label="None / standalone"
          selected={!value}
          onPress={() => change("")}
        />
      )}
      {c.nodes.map((n) => (
        <Chip
          key={n.id}
          label={n.title}
          selected={value === n.id}
          onPress={() => change(n.id)}
        />
      ))}
    </View>
  );
  const pickDays = (
    <View style={row}>
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name, index) => (
        <Chip
          key={name}
          label={name}
          selected={weekdays.includes(index)}
          onPress={() =>
            setWeekdays(
              weekdays.includes(index)
                ? weekdays.filter((x) => x !== index)
                : [...weekdays, index],
            )
          }
        />
      ))}
    </View>
  );
  const beginManual = (type: typeof manual) => {
    setManual(type);
    setProposal(null);
    setError("");
    setChatStep("review");
    setChatOpen(true);
    setCorrection("");
    setAmount("");
    setMinutes("");
    setDate(today);
    setNote("");
    setMood(undefined);
    setEnergy(undefined);
    setAvailable("");
    setHabitIds([]);
    if (type === "goal") {
      setTitle("");
      setTarget("");
      setBaseline("0");
      setMetric("position");
      setUnit("pages");
      setKind("goal");
      setDecrease(false);
      setDeadline("");
    }
    if (type === "habit") {
      setTitle("");
      setUnit("occurrences");
      setTimes("3");
      setMinimum("1");
    }
  };
  const saveManual = () =>
    run(async () => {
      let op: Operation;
      if (manual === "goal")
        op = {
          type: "node",
          value: RoadmapNodeSchema.parse({
            id: uuid(),
            parentId: parent || undefined,
            title,
            kind,
            metric,
            aggregation:
              metric === "children" && unit === "books"
                ? "completed_books"
                : "completed_children",
            unit,
            baseline: Number(baseline),
            target: Number(target),
            direction: decrease ? "decrease" : "increase",
            deadline: deadline || undefined,
            startDate: date || undefined,
            deadlineKind: fixed ? "fixed" : "flexible",
            weekdays,
          }),
        };
      else if (manual === "activity") {
        if (!selected && !habitIds.length)
          throw new Error("Choose a goal or a habit for this activity.");
        if (selected && !node) throw new Error("Choose an existing goal.");
        if (mode !== "complete" && !amount && selected)
          throw new Error("Enter the amount or measurement.");
        op = {
          type: "activity",
          value: {
            id: uuid(),
            date,
            minutes: minutes ? Number(minutes) : undefined,
            note,
            contributions: node
              ? [
                  {
                    nodeId: node.id,
                    mode,
                    value: mode === "complete" ? node.target : Number(amount),
                    unit: node.unit,
                  },
                ]
              : [],
            habitIds,
            supersedes: correction || undefined,
            voided: false,
          },
        };
      } else if (manual === "habit")
        op = {
          type: "habit",
          value: {
            id: uuid(),
            title,
            nodeIds: selected ? [selected] : [],
            frequency: habitFrequency,
            weekdays:
              habitFrequency === "daily" ? [0, 1, 2, 3, 4, 5, 6] : weekdays,
            times: Number(times),
            minimum: Number(minimum),
            unit: unit === "minutes" ? "minutes" : "occurrences",
            start: date,
          },
        };
      else if (manual === "checkin")
        op = {
          type: "checkin",
          value: {
            id: uuid(),
            date,
            mood,
            energy,
            availableMinutes: available ? Number(available) : undefined,
            note,
          },
        };
      else if (manual === "break") {
        if (!selected) throw new Error("Choose a journey or goal.");
        if (!end && !ongoing)
          throw new Error("Choose an end date or ongoing pause.");
        op = {
          type: "break",
          value: {
            id: uuid(),
            nodeId: selected,
            start: date,
            end: ongoing ? undefined : end,
          },
        };
      } else return;
      const p = makeProposal(
        c,
        data.ownerId,
        [op],
        `Review ${manual}: ${title || node?.title || date}.`,
      );
      // Validate schema and all cross-record effects before presenting a save button.
      applyProposal(c, p, data.ownerId);
      setProposal(p);
      setManual(null);
    });
  const sendMessage = () => {
    setChatOpen(true);
    setChatStep("chat");
    return run(async () => {
      const turns = [...conversation, { role: "user", text: draft.text }];
      const text = turns.map((t) => `${t.role}: ${t.text}`).join("\n");
      if (text.length > 8000)
        throw new Error(
          "This conversation is getting long. Start a new conversation to keep the next step focused.",
        );
      setConversation(turns);
      const next = await interpretUpdate(
        text,
        c,
        data.ownerId,
        today,
        selected || undefined,
        true,
      );
      setProposal(next);
      setConversation([
        ...turns,
        ...next.questions.map((text) => ({
          role: "assistant",
          text,
        })),
      ]);
      setDraft({ text: "" });
      setChatStep(next.questions.length ? "chat" : "review");
    });
  };
  return (
    <>
      <Screen
        back={initial === "Preferences"}
        title={
          page === "Today" || page === "Tell Daywrite"
            ? undefined
            : page === "Roadmap"
              ? "Your direction"
              : page
        }
        subtitle={
          page === "Today"
            ? "Your direction, at a pace that fits your life."
            : "Your roadmap and recorded progress stay under your control."
        }
      >
        <ErrorText message={error || draftError} />
        {notice ? (
          <Label accessibilityLiveRegion="polite">{notice}</Label>
        ) : null}
        {page === "Today" && !chatOpen && (
          <ConversationCanvas
            text={draft.text}
            onChange={(text) => setDraft({ text })}
            busy={busy}
            onError={(e) => setError(message(e))}
            onSend={sendMessage}
          />
        )}
        {page === "Today" && (
          <>
            <Section title="A little closer, today" />
            <Label muted>{coachingMessage(c)}</Label>
            <Label>
              {plan.capacity} minutes available today
              {existingMinutes
                ? ` · ${existingMinutes} reserved for existing plans`
                : ""}
              .
            </Label>
            {plan.conflict && (
              <Card>
                <Label>
                  Your proposed work exceeds today’s capacity. Choose what fits;
                  nothing is automatically added to tomorrow.
                </Label>
              </Card>
            )}
            {!plan.steps.length && (
              <Card>
                <Label>
                  {c.nodes.length
                    ? "No action needs proposing today. Rest, record unplanned progress, or review your roadmap."
                    : "Start with something you want to achieve. We will organize the path together."}
                </Label>
                <Button
                  label="Create a roadmap"
                  onPress={() => openConversation()}
                />
              </Card>
            )}
            {c.nodes.some(
              (n) =>
                n.metric === "children" &&
                n.aggregation === "completed_books" &&
                !nodeComplete(c, n.id),
            ) &&
              !plan.steps.length && (
                <Card>
                  <Label>
                    Ready for your next book? Add its title, page count and
                    starting position; your annual roadmap will guide the next
                    step.
                  </Label>
                  <Button
                    label="Choose my next book"
                    onPress={() => {
                      setParent(
                        c.nodes.find(
                          (n) =>
                            n.metric === "children" &&
                            n.aggregation === "completed_books" &&
                            !nodeComplete(c, n.id),
                        )!.id,
                      );
                      setMetric("position");
                      setUnit("pages");
                      setTitle("");
                      setTarget("");
                      setBaseline("0");
                      beginManual("goal");
                    }}
                  />
                </Card>
              )}
            {plan.steps.map((s, i) => (
              <Card key={s.node.id}>
                <Label muted>
                  {i === 0 ? "YOUR MAIN STEP" : "ANOTHER OPTION"}
                </Label>
                <Title small>{s.node.title}</Title>
                <Label>
                  {s.minutes
                    ? `${s.minutes} minutes${s.quantity !== null ? ` · suggested ${s.quantity} ${s.node.unit}` : ""}`
                    : "No remaining capacity today"}
                </Label>
                <Label muted>{s.reason}</Label>
                {s.conflict && (
                  <Label>
                    Review the pace: this step may need more time or a different
                    target date.
                  </Label>
                )}
                {s.smallerMinutes > 0 && (
                  <Label muted>
                    Smaller option: {s.smallerMinutes} minutes of useful work.
                    Log what you actually do; it does not complete the full
                    commitment automatically.
                  </Label>
                )}
                <Button
                  label={`Record ${s.node.title}`}
                  onPress={() => {
                    setSelected(s.node.id);
                    setChatStep("chat");
                    setChatOpen(true);
                  }}
                />
                <Button
                  variant="ghost"
                  label="Hide this suggestion"
                  onPress={() =>
                    review(
                      [
                        {
                          type: "settings",
                          value: {
                            ...c.settings,
                            dismissedNodeIds: [
                              ...c.settings.dismissedNodeIds,
                              s.node.id,
                            ],
                          },
                        },
                      ],
                      `Stop suggesting ${s.node.title} until you restore suggestions in Preferences.`,
                    )
                  }
                />
              </Card>
            ))}
            {c.habits
              .filter((h) => {
                const period = habitPeriod(c, h, today);
                return (
                  period.expected &&
                  !period.paused &&
                  period.completed < period.target
                );
              })
              .slice(0, 5)
              .map((h) => (
                <Card key={h.id}>
                  <Label muted>MAKE IT EASY</Label>
                  <Title small>{h.title}</Title>
                  {h.cue && <Label muted>After {h.cue}</Label>}
                  {h.reward && <Label muted>{h.reward}</Label>}
                  <Label>
                    Begin with {h.minimum} {h.unit}. A small repetition still
                    matters.
                  </Label>
                  <Button
                    label="Tell me how it went"
                    variant="secondary"
                    onPress={() => {
                      setChatStep("chat");
                      setChatOpen(true);
                      setDraft({ text: `Today I practiced ${h.title}. ` });
                    }}
                  />
                </Card>
              ))}
            <Button
              label="Review this week"
              variant="secondary"
              onPress={() => router.navigate("/(tabs)/insights")}
            />
          </>
        )}
        {page === "Roadmap" && (
          <>
            <Button
              label="Describe a new ambition"
              onPress={() => openConversation()}
            />

            {!c.nodes.length && (
              <Label>
                No roadmaps yet. Existing plans remain available below.
              </Label>
            )}
            <View style={row}>
              {["Journeys", "Short-term goals", "Habits", "All"].map(
                (value) => (
                  <Chip
                    key={value}
                    label={value}
                    selected={goalFilter === value}
                    onPress={() => setGoalFilter(value)}
                  />
                ),
              )}
            </View>
            {goalFilter === "Habits" &&
              c.habits.map((h) => (
                <Card key={h.id}>
                  <Title small>{h.title}</Title>
                  {h.cue && <Label muted>After {h.cue}</Label>}
                  {h.reward && <Label muted>{h.reward}</Label>}
                  <Label muted>
                    {h.nodeIds
                      .map((id) => c.nodes.find((n) => n.id === id)?.title)
                      .filter(Boolean)
                      .join(" · ") || "A habit of your own"}
                  </Label>
                  <Label>
                    Small beginning: {h.minimum} {h.unit} · {h.times} times per{" "}
                    {h.frequency === "weekly" ? "week" : "day"}
                  </Label>
                  <Button
                    label="Record a small win"
                    variant="secondary"
                    onPress={() => {
                      setChatStep("chat");
                      setChatOpen(true);
                      setDraft({ text: `I practiced ${h.title} today. ` });
                    }}
                  />
                </Card>
              ))}
            {c.nodes
              .filter(
                (n) =>
                  goalFilter === "All" ||
                  (goalFilter === "Journeys" && !n.parentId) ||
                  (goalFilter === "Short-term goals" && !!n.parentId),
              )
              .map((n) => (
                <Card key={n.id} style={{ marginLeft: n.parentId ? 12 : 0 }}>
                  <Label muted>
                    {n.kind.toUpperCase()}
                    {n.parentId
                      ? ` · ${c.nodes.find((x) => x.id === n.parentId)?.title}`
                      : ""}
                  </Label>
                  <Title small>{n.title}</Title>
                  <Label>
                    {nodeValue(c, n.id)} / {n.target} {n.unit}
                    {nodeComplete(c, n.id) ? " · complete" : ""}
                  </Label>
                  <Progress value={nodePercent(c, n)} />
                  {c.nodes
                    .filter((child) => child.parentId === n.id)
                    .map((child) => (
                      <View
                        key={child.id}
                        style={{
                          padding: 12,
                          marginTop: 8,
                          borderLeftWidth: 2,
                          borderLeftColor: "#86B9BF",
                        }}
                      >
                        <Label>{child.title}</Label>
                        <Progress value={nodePercent(c, child)} />
                      </View>
                    ))}
                  {c.habits
                    .filter((h) => h.nodeIds.includes(n.id))
                    .map((h) => (
                      <Label key={h.id} muted>
                        ↳ {h.title} · start with {h.minimum} {h.unit}
                      </Label>
                    ))}
                  {n.metric === "position" && (
                    <Label muted>
                      {Math.round(nodePercent(c, n))}% through this book.
                      Reading position and recorded effort are separate.
                    </Label>
                  )}
                  {n.metric === "children" && (
                    <Label muted>
                      Only confirmed completed children count. Partial book
                      progress appears on each book.
                    </Label>
                  )}
                  {n.deadline && (
                    <Label muted>
                      {n.deadlineKind} target: {n.deadline}
                    </Label>
                  )}
                  {isUnavailable(c, n.id, today) && (
                    <Label>No action expected right now.</Label>
                  )}
                  <View style={row}>
                    <Button
                      label="Record an update"
                      variant="secondary"
                      onPress={() => {
                        setSelected(n.id);
                        setChatStep("chat");
                        setChatOpen(true);
                      }}
                    />
                    <Button
                      label="Add a child goal"
                      variant="ghost"
                      onPress={() => {
                        setSelected(n.id);
                        setDraft({
                          text: `Help me plan a small supporting goal for ${n.title}.`,
                        });
                        setChatStep("chat");
                        setChatOpen(true);
                      }}
                    />
                  </View>
                  <Button
                    label={n.paused ? "Review resume" : "Pause this goal"}
                    variant="ghost"
                    onPress={() =>
                      review(
                        [{ type: "node", value: { ...n, paused: !n.paused } }],
                        n.paused
                          ? `Resume ${n.title}. Existing deadlines stay unchanged; review whether they still fit.`
                          : `Pause ${n.title}. Progress stays intact.`,
                      )
                    }
                  />
                  <Button
                    label="Edit goal"
                    variant="ghost"
                    onPress={() => {
                      review([{ type: "node", value: n }], `Edit ${n.title}.`);
                    }}
                  />
                </Card>
              ))}
            <Section title="Planned breaks" />
            {c.breaks.map((b) => (
              <Card key={b.id}>
                <Label>
                  {c.nodes.find((n) => n.id === b.nodeId)?.title}: {b.start} →{" "}
                  {b.end ?? "ongoing"}
                </Label>
                {(!b.end || b.end >= today) && (
                  <Button
                    label="Review return from break"
                    variant="secondary"
                    onPress={() =>
                      review(
                        [{ type: "break", value: { ...b, end: today } }],
                        "End this break today. Resume suggestions on the next available day; deadlines are not silently moved.",
                      )
                    }
                  />
                )}
              </Card>
            ))}
            <Button
              label="Plan a break"
              variant="secondary"
              onPress={() => beginManual("break")}
            />
          </>
        )}
        {page === "Habits" && (
          <>
            <Button
              label="Create a habit"
              onPress={() => beginManual("habit")}
            />
            {!c.habits.length && (
              <Label>
                Add a standalone habit or connect one to a goal. Weekly habits
                do not create daily failures.
              </Label>
            )}
            {c.habits.map((h) => {
              const p = habitPeriod(c, h, today);
              return (
                <Card key={h.id}>
                  <Title small>{h.title}</Title>
                  {h.cue && <Label muted>After {h.cue}</Label>}
                  {h.reward && <Label muted>{h.reward}</Label>}
                  <Button
                    label="Review habit settings"
                    variant="ghost"
                    onPress={() =>
                      review(
                        [{ type: "habit", value: h }],
                        `Review ${h.title}. Schedule edits preserve historical commitments.`,
                      )
                    }
                  />
                  <Label>
                    {p.completed} / {p.target} qualifying{" "}
                    {h.frequency === "weekly"
                      ? "days this week"
                      : "commitments today"}
                    {p.paused ? " · paused" : ""}
                    {p.partial ? " · partial effort recorded" : ""}
                  </Label>
                  <Label muted>
                    Minimum {h.minimum} {h.unit}. Multiple logs on one date
                    count as one qualifying day. Planned breaks do not add
                    streak days.
                  </Label>
                  <Button
                    label="Log habit activity"
                    variant="secondary"
                    onPress={() => {
                      beginManual("activity");
                      setSelected("");
                      setHabitIds([h.id]);
                    }}
                  />
                </Card>
              );
            })}
          </>
        )}
        {page === "Insights" && (
          <>
            <CompanionPatterns c={c} today={today} />
            <Section title="Your weekly review" />
            <Button
              label="Ask AI to review my roadmap"
              variant="secondary"
              onPress={() => {
                setChatStep("chat");
                setChatOpen(true);
                setDraft({
                  text: "Review my recorded progress and remaining roadmap. Explain what the evidence shows and propose a realistic adjustment if needed. Do not log new activity or change commitments without review.",
                });
                setProposal(null);
              }}
            />
            <Card>
              <Label>
                {insights.minutes} recorded minutes · {insights.activities}{" "}
                activities in the last seven days.
              </Label>
              <Label muted>{insights.observation}</Label>
              <Label>
                Plan fit today: {plan.capacity} available minutes
                {plan.conflict
                  ? " · proposed workload needs review"
                  : " · suggestions fit your time budget"}
                .
              </Label>
            </Card>
            <Section title="Outcomes" />
            {insights.outcomes.map((o) => (
              <Card key={o.node.id}>
                <Label>
                  {o.node.title}: {o.value} / {o.node.target} {o.node.unit}
                  {o.complete ? " · complete" : ""}
                </Label>
                <Label muted>
                  {o.forecast
                    ? `Estimated finish around ${o.forecast}, if your recent recorded calendar-day pace continues. This is an estimate, not a deadline.`
                    : "Completion estimate: insufficient suitable evidence, already complete, or not applicable to this measurement."}
                </Label>
                <Label muted>
                  {o.node.metric === "observation"
                    ? "Dated measurements describe the outcome; effort is separate."
                    : "Units remain specific to this goal."}
                </Label>
              </Card>
            ))}
            <Section title="Consistency" />
            {insights.habits.map((h) => (
              <Card key={h.habit.id}>
                <Label>
                  {h.habit.title}: {h.completed}/{h.target} this period ·{" "}
                  {h.streak} consecutive completed past periods.
                </Label>
                <Label muted>
                  Paused periods are excluded, not rewarded. No mood streaks.
                </Label>
              </Card>
            ))}
            <Section title="Recorded history" />
            {[...liveActivities(c)]
              .reverse()
              .slice(0, 30)
              .map((a) => (
                <Card key={a.id}>
                  <Label>
                    {a.date}
                    {a.minutes !== undefined
                      ? ` · ${a.minutes} minutes`
                      : " · time not provided"}
                  </Label>
                  {a.contributions.map((x) => (
                    <Label key={x.nodeId}>
                      {c.nodes.find((n) => n.id === x.nodeId)?.title}: {x.mode}{" "}
                      {x.value} {x.unit}
                    </Label>
                  ))}
                  <Button
                    label="Correct this activity"
                    variant="secondary"
                    onPress={() => {
                      review(
                        [
                          {
                            type: "activity",
                            value: { ...a, id: uuid(), supersedes: a.id },
                          },
                        ],
                        `Correct activity from ${a.date}. All existing goal and habit links are preserved for review.`,
                      );
                    }}
                  />
                </Card>
              ))}
            <Section title="Change history" />
            {[...c.history].reverse().map((h) => (
              <Card key={h.id}>
                <Label>
                  {h.label}
                  {h.undone ? " · undone" : ""}
                </Label>
                {!h.undone && h.revision === c.revision && (
                  <Button
                    label="Undo latest update"
                    variant="secondary"
                    onPress={() =>
                      run(async () => {
                        await undoProposal(h.id);
                        setNotice(
                          "Latest update undone. Original receipt retained.",
                        );
                      })
                    }
                  />
                )}
              </Card>
            ))}
            <Label muted>
              Forecasts use at least three days with logged amounts over a
              minimum seven-day window. They may change with your circumstances.
              Check-ins are never used to infer a diagnosis or prove causation.
            </Label>
          </>
        )}
        {page === "Preferences" && (
          <>
            <Field
              label="Default available minutes per day"
              value={budget}
              onChangeText={setBudget}
              keyboardType="number-pad"
            />
            <Button
              label="Review time budget"
              onPress={() =>
                review(
                  [
                    {
                      type: "settings",
                      value: { ...c.settings, dailyMinutes: Number(budget) },
                    },
                  ],
                  `Set daily capacity to ${budget} minutes.`,
                )
              }
            />
            {choices(
              "Coaching style",
              ["gentle", "direct", "minimal"],
              c.settings.coaching,
              (v) =>
                review(
                  [
                    {
                      type: "settings",
                      value: {
                        ...c.settings,
                        coaching: v as "gentle" | "direct" | "minimal",
                      },
                    },
                  ],
                  `Use ${v} coaching.`,
                ),
            )}
            {(
              [
                "personalize",
                "useCheckIns",
                "shareCheckInsWithAI",
                "retainTranscript",
              ] as const
            ).map((key) => (
              <Button
                key={key}
                variant="secondary"
                label={`${settingNames[key]}: ${c.settings[key] ? "on" : "off"}`}
                onPress={() =>
                  review(
                    [
                      {
                        type: "settings",
                        value: { ...c.settings, [key]: !c.settings[key] },
                      },
                    ],
                    `Change ${key}. Check-ins are optional; submitted AI messages may contain sensitive text.`,
                  )
                }
              />
            ))}
            <Button
              label="Restore hidden suggestions"
              variant="secondary"
              onPress={() =>
                review(
                  [
                    {
                      type: "settings",
                      value: { ...c.settings, dismissedNodeIds: [] },
                    },
                  ],
                  "Restore your hidden action suggestions.",
                )
              }
            />
            <Button
              label="Review deletion of all check-ins"
              variant="danger"
              onPress={() =>
                review(
                  [{ type: "delete-checkins" }],
                  "Delete all local mood, energy, availability and private check-in reflections.",
                )
              }
            />
            <Label>
              Cloud roadmap sync excludes check-ins, private reflection text and
              undo snapshots. Your exported backups include local data: store
              them privately.
            </Label>
            <Button
              label="Sync roadmap now"
              loading={busy}
              variant="secondary"
              onPress={() =>
                run(async () => {
                  const next = await syncCompanion(c, data.ownerId);
                  await replaceCompanionSync(next, data.ownerId, c.revision);
                  setNotice(
                    next === c
                      ? "Cloud sync is unavailable in local-only development. Your roadmap is saved here."
                      : "Roadmap synchronization completed.",
                  );
                })
              }
            />
            <Button
              label="Compare with cloud roadmap"
              loading={busy}
              variant="secondary"
              onPress={() =>
                run(async () => {
                  setCloud(await readCloudCompanion(data.ownerId));
                })
              }
            />
            {cloud && (
              <Card>
                <Title small>Review device and cloud</Title>
                <Label>
                  Device: {c.nodes.length} goals, {c.activities.length} activity
                  records. Cloud: {cloud.workspace?.nodes.length ?? 0} goals,{" "}
                  {cloud.workspace?.activities.length ?? 0} activity records.
                </Label>
                <Label>
                  These choices replace one complete roadmap. Export a backup in
                  Profile before discarding a version. Private local check-ins
                  are kept.
                </Label>
                {cloud.workspace && (
                  <Button
                    label="Use the reviewed cloud roadmap on this device"
                    variant="secondary"
                    onPress={() =>
                      run(async () => {
                        if (!cloud.workspace) return;
                        await replaceCompanionSync(
                          {
                            ...cloud.workspace,
                            revision: c.revision + 1,
                            serverVersion: cloud.version,
                            dirty: false,
                            checkIns: c.checkIns,
                            history: [],
                            settings: {
                              ...cloud.workspace.settings,
                              shareCheckInsWithAI:
                                c.settings.shareCheckInsWithAI,
                              retainTranscript: c.settings.retainTranscript,
                            },
                          },
                          data.ownerId,
                          c.revision,
                        );
                        setCloud(null);
                        setNotice("Cloud roadmap accepted on this device.");
                      })
                    }
                  />
                )}
                <Button
                  label="Keep device roadmap; prepare cloud replacement"
                  variant="secondary"
                  onPress={() =>
                    run(async () => {
                      await replaceCompanionSync(
                        {
                          ...c,
                          revision: c.revision + 1,
                          serverVersion: cloud.version,
                          dirty: true,
                          history: [],
                        },
                        data.ownerId,
                        c.revision,
                      );
                      setCloud(null);
                      setNotice(
                        "Device version selected. Press Sync roadmap now to publish it; concurrent cloud changes will still be detected.",
                      );
                    })
                  }
                />
                <Button
                  label="Cancel cloud review"
                  variant="ghost"
                  onPress={() => setCloud(null)}
                />
              </Card>
            )}
            <Label muted>
              {c.dirty
                ? "Roadmap has local changes"
                : "No pending roadmap changes"}
              . Check-ins stay local. Cross-device conflicts are not
              automatically overwritten.
            </Label>
          </>
        )}
        {page === "Preferences" && data.journeys.length > 0 && (
          <>
            <Button
              label="Open existing session plans"
              variant="ghost"
              onPress={() => router.push("/legacy-today")}
            />
            <Button
              label="Existing journeys"
              variant="ghost"
              onPress={() => router.push("/legacy-journeys")}
            />
            <Button
              label="Existing plan insights"
              variant="ghost"
              onPress={() => router.push("/legacy-insights")}
            />
          </>
        )}
      </Screen>

      <Modal
        visible={chatOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (chatStep === "review") setChatStep("chat");
          else {
            setChatOpen(false);
            void cancelVoice();
          }
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(15,25,30,0.45)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={{
              width: "90%",
              height: "90%",

              backgroundColor: t.background,
              borderRadius: 24,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: 14,
                borderBottomWidth: 1,
                borderBottomColor: t.border,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back in conversation"
                onPress={() =>
                  chatStep === "review"
                    ? setChatStep("chat")
                    : setChatOpen(false)
                }
                style={{ padding: 10 }}
              >
                <Label>←</Label>
              </Pressable>
              <Label style={{ fontFamily: "Nunito_700Bold" }}>
                {chatStep === "chat"
                  ? "Daywrite · conversation"
                  : "Review your next step"}
              </Label>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close conversation"
                disabled={busy}
                onPress={() => {
                  setChatOpen(false);
                  void cancelVoice();
                }}
                style={{ padding: 10 }}
              >
                <Label>✕</Label>
              </Pressable>
            </View>
            <ErrorText message={error} />
            {chatStep === "chat" ? (
              <>
                <ScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={{ padding: 16, gap: 12 }}
                  keyboardShouldPersistTaps="handled"
                >
                  {conversation.map((turn, i) => (
                    <View
                      key={i}
                      style={{
                        maxWidth: "88%",
                        alignSelf:
                          turn.role === "user" ? "flex-end" : "flex-start",
                        backgroundColor:
                          turn.role === "user" ? t.secondary : t.surface,
                        padding: 13,
                        borderRadius: 18,
                        borderBottomRightRadius: turn.role === "user" ? 4 : 18,
                        borderBottomLeftRadius: turn.role === "user" ? 18 : 4,
                      }}
                    >
                      <Label>{turn.text}</Label>
                    </View>
                  ))}
                  {busy && (
                    <Label accessibilityLiveRegion="polite">
                      Daywrite is connecting the dots…
                    </Label>
                  )}
                </ScrollView>
                {proposal && !proposal.questions.length && (
                  <Button
                    label="Review draft"
                    variant="secondary"
                    onPress={() => setChatStep("review")}
                  />
                )}
                <ConversationCanvas
                  compact
                  text={draft.text}
                  onChange={(text) => setDraft({ text })}
                  busy={busy}
                  onError={(e) => setError(message(e))}
                  onSend={sendMessage}
                />
              </>
            ) : (
              <ScrollView
                contentContainerStyle={{ padding: 16, gap: 12 }}
                keyboardShouldPersistTaps="handled"
              >
                {" "}
                {chatStep === "review" && (
                  <>
                    <Button
                      label={
                        showTools
                          ? "Close manual tools"
                          : "Prefer to enter something manually?"
                      }
                      variant="ghost"
                      onPress={() => setShowTools(!showTools)}
                    />
                    {showTools && (
                      <View style={row}>
                        {(
                          [
                            "goal",
                            "activity",
                            "habit",
                            "checkin",
                            "break",
                          ] as const
                        ).map((type) => (
                          <Button
                            key={type}
                            label={`Manual ${type}`}
                            variant="secondary"
                            onPress={() => beginManual(type)}
                          />
                        ))}
                      </View>
                    )}
                    {manual && (
                      <Card>
                        <Title small>
                          {manual === "goal"
                            ? "Define a result"
                            : `Add ${manual}`}
                        </Title>
                        {(manual === "goal" || manual === "habit") && (
                          <Field
                            label="Name"
                            value={title}
                            onChangeText={setTitle}
                          />
                        )}
                        {manual === "goal" && (
                          <>
                            {choices(
                              "Type",
                              ["journey", "goal", "checkpoint", "action"],
                              kind,
                              (v) => setKind(v as typeof kind),
                            )}
                            {choices(
                              "Measure",
                              [
                                "position",
                                "cumulative",
                                "observation",
                                "deliverable",
                                "children",
                              ],
                              metric,
                              (v) => {
                                setMetric(v as typeof metric);
                                setUnit(
                                  v === "position"
                                    ? "pages"
                                    : v === "children"
                                      ? "books"
                                      : "items",
                                );
                              },
                            )}
                            <Label>Parent (optional)</Label>
                            {pickNode(parent, setParent, true)}
                            <Field
                              label={
                                metric === "position" ? "Total pages" : "Target"
                              }
                              value={target}
                              onChangeText={setTarget}
                              keyboardType="decimal-pad"
                            />
                            <Field
                              label={
                                metric === "position"
                                  ? "Starting page (not new activity)"
                                  : "Baseline"
                              }
                              value={baseline}
                              onChangeText={setBaseline}
                              keyboardType="decimal-pad"
                            />
                            <Field
                              label="Unit"
                              value={unit}
                              onChangeText={setUnit}
                            />
                            {metric === "observation" && (
                              <Chip
                                label="Lower is better"
                                selected={decrease}
                                onPress={() => setDecrease(!decrease)}
                              />
                            )}
                            <Field
                              label="Target date (optional, YYYY-MM-DD)"
                              value={deadline}
                              onChangeText={setDeadline}
                            />
                            <Chip
                              label="Fixed external deadline"
                              selected={fixed}
                              onPress={() => setFixed(!fixed)}
                            />
                            <Label>Available days</Label>
                            {pickDays}
                          </>
                        )}
                        {(manual === "activity" ||
                          manual === "habit" ||
                          manual === "break") && (
                          <>
                            <Label>
                              Related goal (optional for standalone habits)
                            </Label>
                            {pickNode(selected, setSelected, true)}
                          </>
                        )}
                        {manual !== "goal" && (
                          <Field
                            label="Date (YYYY-MM-DD)"
                            value={date}
                            onChangeText={setDate}
                          />
                        )}
                        {manual === "activity" && (
                          <>
                            {choices(
                              "Contribution",
                              [
                                "delta",
                                "absolute",
                                "reread",
                                "observation",
                                "complete",
                              ],
                              mode,
                              (v) => setMode(v as typeof mode),
                            )}
                            <Label muted>
                              Delta adds work; absolute sets position; reread
                              records effort without moving position; complete
                              explicitly finishes a book/deliverable.
                            </Label>
                            {mode !== "complete" && (
                              <Field
                                label={`Amount ${node?.unit ?? ""}`}
                                value={amount}
                                onChangeText={setAmount}
                                keyboardType="decimal-pad"
                              />
                            )}
                            <Field
                              label="Time spent in minutes (optional)"
                              value={minutes}
                              onChangeText={setMinutes}
                              keyboardType="decimal-pad"
                            />
                            <Label>Credit these habits explicitly</Label>
                            <View style={row}>
                              {c.habits.map((h) => (
                                <Chip
                                  key={h.id}
                                  label={h.title}
                                  selected={habitIds.includes(h.id)}
                                  onPress={() =>
                                    setHabitIds(
                                      habitIds.includes(h.id)
                                        ? habitIds.filter((x) => x !== h.id)
                                        : [...habitIds, h.id],
                                    )
                                  }
                                />
                              ))}
                            </View>
                            <Field
                              label="Reflection (optional)"
                              value={note}
                              onChangeText={setNote}
                            />
                          </>
                        )}
                        {manual === "habit" && (
                          <>
                            {choices(
                              "Frequency",
                              ["daily", "weekdays", "weekly"],
                              habitFrequency,
                              (v) =>
                                setHabitFrequency(v as typeof habitFrequency),
                            )}
                            {habitFrequency === "weekly" && (
                              <Field
                                label="Times per week"
                                value={times}
                                onChangeText={setTimes}
                                keyboardType="number-pad"
                              />
                            )}
                            {habitFrequency !== "daily" && pickDays}
                            {choices(
                              "Qualifying unit",
                              ["occurrences", "minutes"],
                              unit,
                              (v) => setUnit(v),
                            )}
                            <Field
                              label="Minimum to qualify"
                              value={minimum}
                              onChangeText={setMinimum}
                              keyboardType="decimal-pad"
                            />
                          </>
                        )}
                        {manual === "checkin" && (
                          <>
                            <Label>
                              Optional. Skip any field. Check-ins remain on this
                              device and in your exported backup.
                            </Label>
                            {choices(
                              "Mood",
                              ["low", "okay", "good"],
                              mood,
                              (v) => setMood(v as typeof mood),
                            )}
                            {choices(
                              "Energy",
                              ["low", "medium", "high"],
                              energy,
                              (v) => setEnergy(v as typeof energy),
                            )}
                            <Field
                              label="Available minutes today (optional)"
                              value={available}
                              onChangeText={setAvailable}
                              keyboardType="number-pad"
                            />
                            <Field
                              label="Private reflection (optional)"
                              value={note}
                              onChangeText={setNote}
                            />
                          </>
                        )}
                        {manual === "break" && (
                          <>
                            <Field
                              label="End date (YYYY-MM-DD)"
                              value={end}
                              onChangeText={setEnd}
                            />
                            <Chip
                              label="Ongoing pause"
                              selected={ongoing}
                              onPress={() => setOngoing(!ongoing)}
                            />
                          </>
                        )}
                        <Button
                          label="Review manual update"
                          loading={busy}
                          onPress={saveManual}
                        />
                        <Button
                          label="Cancel manual entry"
                          variant="ghost"
                          onPress={() => setManual(null)}
                        />
                      </Card>
                    )}
                    {proposal && !proposal.questions.length && (
                      <Card>
                        <Title small>Review before saving</Title>
                        <Label>{proposal.summary}</Label>
                        <Label muted>
                          Source: {proposal.source}. Nothing has changed yet.
                        </Label>
                        {proposal.questions.map((q, i) => (
                          <Label key={i}>{q}</Label>
                        ))}
                        {proposal.questions.length > 0 && (
                          <Label>
                            Add the missing details to your message or choose
                            context, then prepare it again. Manual entry is
                            always available.
                          </Label>
                        )}
                        {proposal.operations
                          .filter(
                            (op) =>
                              op.type === "activity" && op.value.experience,
                          )
                          .map(
                            (op, i) =>
                              op.type === "activity" && (
                                <Card key={`experience-${i}`}>
                                  <Title small>
                                    {op.value.experience?.title}
                                  </Title>
                                  <Label>{op.value.experience?.place}</Label>
                                  <Label muted>
                                    This moment is separate from your goal
                                    progress.
                                  </Label>
                                </Card>
                              ),
                          )}
                        <Button
                          label={
                            editDetails
                              ? "Hide draft details"
                              : "Edit draft details"
                          }
                          variant="ghost"
                          onPress={() => setEditDetails(!editDetails)}
                        />
                        {!editDetails &&
                          proposal.operations.map((op, i) => (
                            <Card key={`summary-${i}`}>
                              <Label muted>{op.type.toUpperCase()}</Label>
                              <Label>
                                {op.type === "node"
                                  ? `${op.value.title} · ${op.value.target} ${op.value.unit}`
                                  : op.type === "habit"
                                    ? `${op.value.title} · start with ${op.value.minimum} ${op.value.unit}`
                                    : op.type === "checkin"
                                      ? `Your check-in: ${op.value.mood || "mood not specified"} · ${op.value.energy || "energy not specified"}`
                                      : op.type === "activity"
                                        ? op.value.experience?.title ||
                                          op.value.contributions
                                            .map(
                                              (x) =>
                                                `${x.mode}: ${x.value} ${x.unit}`,
                                            )
                                            .join(" · ") ||
                                          "Habit practice"
                                        : op.type === "break"
                                          ? `A planned pause from ${op.value.start}`
                                          : "Your preferences"}
                              </Label>
                            </Card>
                          ))}
                        {editDetails &&
                          proposal.operations.map((op, i) => (
                            <Card key={`${proposal.id}:${i}`}>
                              <Label>
                                {
                                  {
                                    node: "Goal or roadmap",
                                    activity: "Activity",
                                    habit: "Habit",
                                    checkin: "Optional check-in",
                                    break: "Planned break",
                                    settings: "Preferences",
                                    "delete-checkins": "Delete check-ins",
                                  }[op.type]
                                }
                              </Label>
                              {op.type === "node" && (
                                <>
                                  <Label>
                                    {op.value.metric === "position"
                                      ? "Track reading position against total pages"
                                      : op.value.metric === "children"
                                        ? op.value.aggregation ===
                                          "completed_books"
                                          ? "Count confirmed finished books throughout this roadmap"
                                          : "Count explicitly completed child goals"
                                        : op.value.metric === "observation"
                                          ? "Track dated measurements separately from effort"
                                          : op.value.metric === "deliverable"
                                            ? "Complete an explicit deliverable"
                                            : "Accumulate completed work"}
                                  </Label>
                                  <Field
                                    label="Goal starts (optional, YYYY-MM-DD)"
                                    value={op.value.startDate ?? ""}
                                    onChangeText={(startDate) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          startDate: startDate || undefined,
                                        },
                                      })
                                    }
                                  />
                                  <Field
                                    label="Goal unit"
                                    value={op.value.unit}
                                    onChangeText={(unit) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: { ...op.value, unit },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Suggested action minutes"
                                    value={String(op.value.minutes)}
                                    keyboardType="number-pad"
                                    onChangeText={(v) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    minutes: Number(v),
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Priority (1 highest, 5 lowest)"
                                    value={String(op.value.priority)}
                                    keyboardType="number-pad"
                                    onChangeText={(v) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    priority: Number(v),
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Label>
                                    Dependencies: finish these before suggesting
                                    this goal
                                  </Label>
                                  <View style={row}>
                                    {c.nodes
                                      .filter((n) => n.id !== op.value.id)
                                      .map((n) => (
                                        <Chip
                                          key={n.id}
                                          label={n.title}
                                          selected={op.value.dependencies.includes(
                                            n.id,
                                          )}
                                          onPress={() =>
                                            setProposal({
                                              ...proposal,
                                              operations:
                                                proposal.operations.map(
                                                  (x, j) =>
                                                    j === i
                                                      ? {
                                                          ...op,
                                                          value: {
                                                            ...op.value,
                                                            dependencies:
                                                              op.value.dependencies.includes(
                                                                n.id,
                                                              )
                                                                ? op.value.dependencies.filter(
                                                                    (id) =>
                                                                      id !==
                                                                      n.id,
                                                                  )
                                                                : [
                                                                    ...op.value
                                                                      .dependencies,
                                                                    n.id,
                                                                  ],
                                                          },
                                                        }
                                                      : x,
                                                ),
                                            })
                                          }
                                        />
                                      ))}
                                  </View>
                                  <Label>Parent roadmap</Label>
                                  {pickNode(
                                    op.value.parentId ?? "",
                                    (id) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          parentId: id || undefined,
                                        },
                                      }),
                                    true,
                                  )}
                                  <Label>Available days</Label>
                                  <View style={row}>
                                    {[
                                      "Sun",
                                      "Mon",
                                      "Tue",
                                      "Wed",
                                      "Thu",
                                      "Fri",
                                      "Sat",
                                    ].map((day, d) => (
                                      <Chip
                                        key={day}
                                        label={day}
                                        selected={op.value.weekdays.includes(d)}
                                        onPress={() =>
                                          editReviewed(i, {
                                            ...op,
                                            value: {
                                              ...op.value,
                                              weekdays:
                                                op.value.weekdays.includes(d)
                                                  ? op.value.weekdays.filter(
                                                      (x) => x !== d,
                                                    )
                                                  : [...op.value.weekdays, d],
                                            },
                                          })
                                        }
                                      />
                                    ))}
                                  </View>
                                  <Field
                                    label="Goal name"
                                    value={op.value.title}
                                    onChangeText={(title) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: { ...op.value, title },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Goal target"
                                    value={String(op.value.target)}
                                    keyboardType="decimal-pad"
                                    onChangeText={(v) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    target: Number(v),
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Goal deadline (optional)"
                                    value={op.value.deadline ?? ""}
                                    onChangeText={(v) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    deadline: v || undefined,
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Goal total/baseline position"
                                    value={String(op.value.baseline)}
                                    onChangeText={(v) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    baseline: Number(v),
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                </>
                              )}
                              {op.type === "activity" && (
                                <>
                                  <Field
                                    label="Activity date"
                                    value={op.value.date}
                                    onChangeText={(date) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: { ...op.value, date },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Recorded minutes (blank if unknown)"
                                    value={
                                      op.value.minutes === undefined
                                        ? ""
                                        : String(op.value.minutes)
                                    }
                                    onChangeText={(v) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    minutes: v
                                                      ? Number(v)
                                                      : undefined,
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  {op.value.contributions.map((x, k) => (
                                    <View key={x.nodeId}>
                                      <Label>
                                        {c.nodes.find((n) => n.id === x.nodeId)
                                          ?.title ?? "New goal"}{" "}
                                        · {x.mode} · {x.unit}
                                      </Label>
                                      <ReviewedAmount
                                        label="Recorded amount"
                                        value={x.value}
                                        onChangeAmount={(v) =>
                                          setProposal({
                                            ...proposal,
                                            operations: proposal.operations.map(
                                              (o, j) =>
                                                j === i
                                                  ? {
                                                      ...op,
                                                      value: {
                                                        ...op.value,
                                                        contributions:
                                                          op.value.contributions.map(
                                                            (item, index) =>
                                                              index === k
                                                                ? {
                                                                    ...item,
                                                                    value: v,
                                                                  }
                                                                : item,
                                                          ),
                                                      },
                                                    }
                                                  : o,
                                            ),
                                          })
                                        }
                                      />
                                    </View>
                                  ))}
                                  <View style={row}>
                                    {c.habits.map((h) => (
                                      <Chip
                                        key={h.id}
                                        label={h.title}
                                        selected={op.value.habitIds.includes(
                                          h.id,
                                        )}
                                        onPress={() =>
                                          setProposal({
                                            ...proposal,
                                            operations: proposal.operations.map(
                                              (o, j) =>
                                                j === i
                                                  ? {
                                                      ...op,
                                                      value: {
                                                        ...op.value,
                                                        habitIds:
                                                          op.value.habitIds.includes(
                                                            h.id,
                                                          )
                                                            ? op.value.habitIds.filter(
                                                                (id) =>
                                                                  id !== h.id,
                                                              )
                                                            : [
                                                                ...op.value
                                                                  .habitIds,
                                                                h.id,
                                                              ],
                                                      },
                                                    }
                                                  : o,
                                            ),
                                          })
                                        }
                                      />
                                    ))}
                                  </View>
                                </>
                              )}
                              {op.type === "checkin" && (
                                <>
                                  <Label>
                                    {op.value.date} · Mood:{" "}
                                    {op.value.mood ?? "not provided"} · Energy:{" "}
                                    {op.value.energy ?? "not provided"}
                                  </Label>
                                  <Label>
                                    Available time:{" "}
                                    {op.value.availableMinutes ??
                                      "not provided"}
                                    {op.value.availableMinutes !== undefined
                                      ? " minutes"
                                      : ""}
                                  </Label>
                                  <Field
                                    label="Check-in reflection"
                                    value={op.value.note}
                                    onChangeText={(note) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: { ...op.value, note },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                </>
                              )}
                              {op.type === "checkin" && (
                                <>
                                  {choices(
                                    "Update mood",
                                    ["not provided", "low", "okay", "good"],
                                    op.value.mood ?? "not provided",
                                    (v) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          mood:
                                            v === "not provided"
                                              ? undefined
                                              : (v as "low" | "okay" | "good"),
                                        },
                                      }),
                                  )}
                                  {choices(
                                    "Update energy",
                                    ["not provided", "low", "medium", "high"],
                                    op.value.energy ?? "not provided",
                                    (v) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          energy:
                                            v === "not provided"
                                              ? undefined
                                              : (v as
                                                  "low" | "medium" | "high"),
                                        },
                                      }),
                                  )}
                                </>
                              )}
                              {op.type === "habit" && (
                                <>
                                  {choices(
                                    "Habit frequency",
                                    ["daily", "weekdays", "weekly"],
                                    op.value.frequency,
                                    (v) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          frequency: v as
                                            "daily" | "weekdays" | "weekly",
                                        },
                                      }),
                                  )}
                                  <Field
                                    label="Qualifying days per week"
                                    value={String(op.value.times)}
                                    keyboardType="number-pad"
                                    onChangeText={(v) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          times: Number(v),
                                        },
                                      })
                                    }
                                  />
                                  <Field
                                    label="Habit minimum"
                                    value={String(op.value.minimum)}
                                    keyboardType="decimal-pad"
                                    onChangeText={(v) =>
                                      editReviewed(i, {
                                        ...op,
                                        value: {
                                          ...op.value,
                                          minimum: Number(v),
                                        },
                                      })
                                    }
                                  />
                                  <Label>Support these goals</Label>
                                  <View style={row}>
                                    {c.nodes.map((n) => (
                                      <Chip
                                        key={n.id}
                                        label={n.title}
                                        selected={op.value.nodeIds.includes(
                                          n.id,
                                        )}
                                        onPress={() =>
                                          editReviewed(i, {
                                            ...op,
                                            value: {
                                              ...op.value,
                                              nodeIds:
                                                op.value.nodeIds.includes(n.id)
                                                  ? op.value.nodeIds.filter(
                                                      (id) => id !== n.id,
                                                    )
                                                  : [...op.value.nodeIds, n.id],
                                            },
                                          })
                                        }
                                      />
                                    ))}
                                  </View>
                                  <Label>
                                    Weekly schedule edits apply from next
                                    Monday; historical targets stay unchanged.
                                  </Label>
                                </>
                              )}
                              {op.type === "habit" && (
                                <>
                                  <Field
                                    label="Habit name"
                                    value={op.value.title}
                                    onChangeText={(title) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: { ...op.value, title },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Label>
                                    {op.value.frequency}: {op.value.times}{" "}
                                    qualifying days per week; minimum{" "}
                                    {op.value.minimum} {op.value.unit}.
                                  </Label>
                                  <Label>
                                    Starts {op.value.start}. Connected goals:{" "}
                                    {op.value.nodeIds
                                      .map(
                                        (id) =>
                                          c.nodes.find((n) => n.id === id)
                                            ?.title ?? "new goal",
                                      )
                                      .join(", ") || "standalone"}
                                    .
                                  </Label>
                                </>
                              )}
                              {op.type === "break" && (
                                <>
                                  <Label>
                                    {c.nodes.find(
                                      (n) => n.id === op.value.nodeId,
                                    )?.title ?? "Journey"}
                                  </Label>
                                  <Field
                                    label="Break starts"
                                    value={op.value.start}
                                    onChangeText={(start) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: { ...op.value, start },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                  <Field
                                    label="Break ends (blank for ongoing)"
                                    value={op.value.end ?? ""}
                                    onChangeText={(end) =>
                                      setProposal({
                                        ...proposal,
                                        operations: proposal.operations.map(
                                          (x, j) =>
                                            j === i
                                              ? {
                                                  ...op,
                                                  value: {
                                                    ...op.value,
                                                    end: end || undefined,
                                                  },
                                                }
                                              : x,
                                        ),
                                      })
                                    }
                                  />
                                </>
                              )}
                              {op.type === "settings" && (
                                <Label>
                                  Daily time: {op.value.dailyMinutes} minutes.
                                  Coaching: {op.value.coaching}. Personalized
                                  suggestions:{" "}
                                  {op.value.personalize ? "on" : "off"}. Use
                                  check-in availability:{" "}
                                  {op.value.useCheckIns ? "on" : "off"}. Share
                                  check-in history with AI:{" "}
                                  {op.value.shareCheckInsWithAI ? "on" : "off"}.
                                  Retain submitted transcripts:{" "}
                                  {op.value.retainTranscript ? "on" : "off"}.
                                </Label>
                              )}
                              {op.type === "delete-checkins" && (
                                <Label>
                                  Delete all check-ins and remove their contents
                                  from undo history. Exported copies outside
                                  this app are unaffected.
                                </Label>
                              )}
                              <Button
                                label="Remove this change"
                                variant="ghost"
                                onPress={() =>
                                  setProposal({
                                    ...proposal,
                                    operations: proposal.operations.filter(
                                      (_, j) => j !== i,
                                    ),
                                  })
                                }
                              />
                            </Card>
                          ))}
                        <Button
                          label={
                            proposal.operations.some(
                              (op) => op.type === "node" || op.type === "habit",
                            )
                              ? "Create"
                              : "Save update"
                          }
                          loading={busy}
                          disabled={
                            !!proposal.questions.length ||
                            !proposal.operations.length
                          }
                          onPress={() =>
                            run(async () => {
                              await confirmProposal(proposal);
                              setConversation([]);
                              setChatOpen(false);
                              setChatStep("chat");
                              setPage(initial);
                              setEditDetails(false);
                              setProposal(null);
                              if (!c.settings.retainTranscript) {
                                setDraft({ text: "" });
                                await clearDraft();
                              }
                              setNotice("Saved on this device.");
                            })
                          }
                        />
                        <Button
                          label="Cancel"
                          variant="ghost"
                          onPress={() => {
                            setProposal(null);
                            setChatOpen(false);
                            setChatStep("chat");
                          }}
                        />
                      </Card>
                    )}
                  </>
                )}
              </ScrollView>
            )}
            <ThinkingGlow active={busy} />
          </KeyboardAvoidingView>
        </View>
      </Modal>
      <ThinkingGlow active={busy && !chatOpen} />
    </>
  );
}
function ReviewedAmount({
  label,
  value,
  onChangeAmount,
}: {
  label: string;
  value: number;
  onChangeAmount: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  return (
    <Field
      label={label}
      keyboardType="decimal-pad"
      value={text}
      onChangeText={(input) => {
        setText(input);
        onChangeAmount(input.trim() ? Number(input) : Number.NaN);
      }}
    />
  );
}
