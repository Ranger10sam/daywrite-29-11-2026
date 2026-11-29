import { useState } from "react";
import { router } from "expo-router";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import {
  Button,
  Empty,
  Field,
  Label,
  Screen,
  styles,
  Chip,
} from "../../src/components/ui";
import { View } from "react-native";
import { JourneyCard } from "../../src/components/journey";

export default function Journeys() {
  const journeys = useDaywriteStore((s) => s.data.journeys);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const filtered = journeys.filter(
    (j) =>
      (filter === "all" || j.status === filter) &&
      `${j.title} ${j.description} ${j.unit}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <Screen
      title="Your journeys"
      subtitle="A little intention. A world of possibility."
      action={
        <Button
          label="New"
          icon="add"
          onPress={() => router.push("/journey/new")}
        />
      }
    >
      <View style={styles.wrap}>
        {["active", "paused", "completed", "archived", "all"].map((f) => (
          <Chip
            key={f}
            label={f[0]!.toUpperCase() + f.slice(1)}
            selected={f === filter}
            onPress={() => setFilter(f)}
          />
        ))}
      </View>
      <Field
        label="Find a journey"
        placeholder="Search your goals…"
        value={query}
        onChangeText={setQuery}
      />
      <Label muted style={{ fontSize: 12, marginVertical: 12 }}>
        {filtered.length} {filter === "all" ? "" : filter}{" "}
        {filtered.length === 1 ? "journey" : "journeys"}
      </Label>
      {filtered.map((j) => (
        <JourneyCard key={j.id} journey={j} />
      ))}
      {!filtered.length && (
        <Empty
          icon="trail-sign-outline"
          title="Make space for a goal"
          description="What would you love to be a little closer to? Start small. You can adapt as you go."
          action="Create a journey"
          onPress={() => router.push("/journey/new")}
        />
      )}
    </Screen>
  );
}
