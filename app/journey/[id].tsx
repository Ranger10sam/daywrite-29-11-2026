import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { progress } from "../../src/core/engine";
import { measurableMilestones } from "../../src/core/measurement";
import { AdaptiveSuggestions } from "../../src/components/AdaptiveSuggestions";
import { PlanHistory } from "../../src/components/PlanHistory";
import { localDate } from "../../src/core/schedule";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorText,
  Field,
  Label,
  Progress,
  Screen,
  Section,
  styles,
  Title,
  confirmAction,
  useTask,
} from "../../src/components/ui";
import { MissionCard, formatNumber } from "../../src/components/journey";
import type { Note } from "../../src/core/types";
import { useTheme } from "../../src/theme/useTheme";

export default function JourneyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useDaywriteStore();
  const journey = store.data.journeys.find((j) => j.id === id);
  const t = useTheme();
  const task = useTask();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<Note["kind"]>("reflection");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  if (!journey)
    return (
      <Screen back>
        <Empty
          title="Journey unavailable"
          description="This journey may be in a different account. Your data stays separate for each account."
        />
      </Screen>
    );
  const today = localDate(new Date(), journey.schedule.timezone);
  const missions = store.data.missions
    .filter(
      (m) =>
        m.journeyId === id && m.date >= today &&
        ["scheduled", "partial", "in_progress"].includes(m.status),
    )
    .sort((a, b) => a.date.localeCompare(b.date) ||
      (a.scheduledTime ?? "").localeCompare(b.scheduledTime ?? ""));
  const milestones = measurableMilestones(journey);
  const notes = store.data.notes
    .filter(
      (n) =>
        n.journeyId === id &&
        n.text.toLowerCase().includes(search.toLowerCase()),
    )
    .slice()
    .reverse();
  return (
    <Screen
      back
      title={journey.title}
      subtitle={
        journey.description || "Your goal. Your pace. Your next chapter."
      }
    >
      <View style={styles.wrap}>
        <Chip label={journey.category} />
        <Chip label={journey.status} selected />
        <Chip label={`Due ${journey.targetDate}`} />
      </View>
      <Card style={{ marginTop: 18, backgroundColor: t.secondary }}>
        <Label muted style={styles.eyebrow}>
          MEANINGFUL PROGRESS
        </Label>
        <Title>{Math.round(progress(journey))}%</Title>
        <Label>
          {formatNumber(journey.currentValue)} of{" "}
          {formatNumber(journey.targetValue)} {journey.unit}
        </Label>
        <Progress value={progress(journey)} />
        <Label muted style={{ fontSize: 12 }}>
          Goal progress measures recorded work. Calendar adherence is separate.
        </Label>
      </Card>
      <View style={[styles.row, { marginTop: 12 }]}>
        <Button
          label="Edit journey"
          icon="create-outline"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => router.push(`/journey/edit?id=${id}`)}
        />
        <Button
          label="Share a win"
          icon="share-outline"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => router.push(`/share/${id}`)}
        />
      </View>
      <Section title="Record a little progress" />
      <Field
        label={`Add progress (${journey.unit})`}
        placeholder="How much did you do?"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <Button
        label="Save progress"
        disabled={!amount.trim()}
        onPress={() =>
          task
            .run(async () => {
              await store.logProgress(id, Number(amount));
              setAmount("");
            }, "Progress recorded")
            .then(() => {})
        }
      />
      <ErrorText message={task.error} />
      <Section title="Milestones" />
      {milestones.map((m) => (
        <Card key={m.id} style={{ padding: 15, marginBottom: 8 }}>
          <View style={styles.row}>
            <Label style={{ fontSize: 22, color: t.strong }}>
              {m.completed ? "✓" : "○"}
            </Label>
            <View style={{ flex: 1 }}>
              <Label style={{ fontFamily: "Nunito_700Bold" }}>{m.title}</Label>
              <Label muted style={{ fontSize: 12 }}>
                {formatNumber(m.targetValue)} {journey.unit} ·{" "}
                {m.completed ? "reached" : "not yet reached"}
              </Label>
            </View>
          </View>
        </Card>
      ))}
      <Section title="Next session" />
      {missions[0] ? (
        <>
          <Label muted style={{ marginBottom: 8 }}>
            {missions[0].date === today ? "Today" : missions[0].date}
          </Label>
          <MissionCard mission={missions[0]} journey={journey} />
        </>
      ) : <Label muted>No upcoming sessions.</Label>}
      <AdaptiveSuggestions journey={journey} />
      <Button
        label="Explore Rescue Mode"
        icon="heart-outline"
        variant="secondary"
        onPress={() => router.push(`/rescue/${id}`)}
      />
      <PlanHistory journeyId={id} />
      <Section title="Your private notes" />
      <Label muted style={{ fontSize: 12 }}>
        Notes stay private and are excluded from AI by default.
      </Label>
      <View style={styles.wrap}>
        {(["reflection", "obstacle", "win", "lesson", "note"] as const).map(
          (k) => (
            <Chip
              key={k}
              label={k}
              selected={kind === k}
              onPress={() => setKind(k)}
            />
          ),
        )}
      </View>
      <Field
        label={editing ? "Edit your note" : "A thought for your journey"}
        multiline
        value={note}
        onChangeText={setNote}
        placeholder="What moved you forward? What got in the way?"
        maxLength={20000}
      />
      <Button
        label={editing ? "Save note changes" : "Save private note"}
        disabled={!note.trim()}
        onPress={() =>
          task
            .run(async () => {
              if (editing)
                await store.updateNote(editing, { text: note, kind });
              else await store.addNote(id, note, kind);
              setNote("");
              setEditing(null);
            }, "Private note saved")
            .then(() => {})
        }
      />
      {editing && (
        <Button
          label="Cancel edit"
          variant="ghost"
          onPress={() => {
            setEditing(null);
            setNote("");
          }}
        />
      )}
      <Field
        label="Search your notes"
        value={search}
        onChangeText={setSearch}
        placeholder="Find a thought…"
      />
      {notes.map((n) => (
        <Card key={n.id} style={{ marginBottom: 10 }}>
          <Label muted style={{ fontSize: 11 }}>
            {n.kind.toUpperCase()} ·{" "}
            {new Date(n.createdAt).toLocaleDateString()}
          </Label>
          <Label selectable>{n.text}</Label>
          <View style={styles.row}>
            <Button
              label="Edit"
              variant="ghost"
              onPress={() => {
                setEditing(n.id);
                setNote(n.text);
                setKind(n.kind);
              }}
            />
            <Button
              label="Delete"
              variant="ghost"
              onPress={() =>
                confirmAction(
                  "Delete this note?",
                  "This removes the selected note from your journey.",
                  () => {
                    void task.run(() => store.deleteNote(n.id));
                  },
                )
              }
            />
          </View>
        </Card>
      ))}
      <Section title="Keep your journey flexible" />
      <Button
        label={journey.status === "paused" ? "Resume journey" : "Pause journey"}
        variant="secondary"
        onPress={() =>
          task
            .run(() =>
              store.updateJourney(id, {
                status: journey.status === "paused" ? "active" : "paused",
              }),
            )
            .then(() => {})
        }
      />
      <Button
        label={
          journey.status === "archived"
            ? "Restore to active"
            : "Archive journey"
        }
        variant="ghost"
        onPress={() =>
          confirmAction(
            "Change journey status?",
            "All recorded progress and notes will be kept.",
            () => {
              void task.run(() =>
                store.updateJourney(id, {
                  status: journey.status === "archived" ? "active" : "archived",
                }),
              );
            },
          )
        }
      />
    </Screen>
  );
}
