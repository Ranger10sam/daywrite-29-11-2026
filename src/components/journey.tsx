import { View } from "react-native";
import { router } from "expo-router";
import { Card, Chip, Icon, IconName, Label, Progress, styles } from "./ui";
import type { Category, Journey, Mission } from "../core/types";
import { progress } from "../core/engine";
import { formatNumber, sessionTarget } from "../core/measurement";
import { useTheme } from "../theme/useTheme";

export { formatNumber } from "../core/measurement";

export const categoryIcons: Record<Category, IconName> = {
  fitness: "fitness-outline",
  learning: "school-outline",
  reading: "book-outline",
  creativity: "color-palette-outline",
  career: "briefcase-outline",
  personal: "leaf-outline",
  custom: "sparkles-outline",
};
export const categoryColors: Record<Category, string> = {
  fitness: "#E7EFE1",
  learning: "#EDE7FA",
  reading: "#E6F0FB",
  creativity: "#FFF0E4",
  career: "#EDE7FA",
  personal: "#E5F1E8",
  custom: "#FAE8ED",
};
export function JourneyCard({ journey }: { journey: Journey }) {
  const t = useTheme();
  return (
    <Card
      onPress={() => router.push(`/journey/${journey.id}`)}
      style={{ marginBottom: 12 }}
    >
      <View style={styles.row}>
        <View
          style={[
            styles.iconDisc,
            { backgroundColor: categoryColors[journey.category] },
          ]}
        >
          <Icon
            name={categoryIcons[journey.category]}
            color="#344054"
            size={26}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Label style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18 }}>
            {journey.title}
          </Label>
          <Label muted style={{ fontSize: 13, textTransform: "capitalize" }}>
            {journey.category} · {journey.status}
          </Label>
        </View>
        <Icon name="chevron-forward" size={18} color={t.muted} />
      </View>
      <View
        style={[styles.row, { justifyContent: "space-between", marginTop: 8 }]}
      >
        <Label muted style={{ fontSize: 13 }}>
          {formatNumber(journey.currentValue)} /{" "}
          {formatNumber(journey.targetValue)} {journey.unit}
        </Label>
        <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
          {Math.round(progress(journey))}%
        </Label>
      </View>
      <Progress value={progress(journey)} />
      <Label muted style={{ fontSize: 12 }}>
        Your next chapter · target {journey.targetDate}
      </Label>
    </Card>
  );
}
export function MissionCard({
  mission,
  journey,
}: {
  mission: Mission;
  journey?: Journey;
}) {
  const t = useTheme();
  const done = mission.status === "completed";
  return (
    <Card
      onPress={() => router.push(`/mission/${mission.id}`)}
      style={{ marginBottom: 10 }}
    >
      <View style={styles.row}>
        <View
          style={[
            styles.iconDisc,
            {
              height: 44,
              width: 44,
              borderRadius: 15,
              backgroundColor: done
                ? t.secondary
                : categoryColors[journey?.category ?? "custom"],
            },
          ]}
        >
          <Icon
            name={
              done ? "checkmark" : categoryIcons[journey?.category ?? "custom"]
            }
            color={done ? t.strong : "#344054"}
          />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Label
            muted
            style={{
              fontSize: 11,
              fontFamily: "Nunito_700Bold",
              textTransform: "uppercase",
              letterSpacing: 0.8,
            }}
          >
            {journey?.title ?? "Your journey"}
          </Label>
          <Label style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16 }}>
            {mission.title}
          </Label>
          <Label muted style={{ fontSize: 12 }}>
            {mission.minutes} min · {journey
              ? sessionTarget(journey, mission.quantity)
              : `${formatNumber(mission.quantity)} ${mission.unit}`}
            {mission.scheduledTime || journey
              ? ` · ${mission.scheduledTime ?? journey?.schedule.time}`
              : ""}
          </Label>
        </View>
        <Icon
          name={done ? "checkmark-circle" : "arrow-forward-circle-outline"}
          color={done ? t.strong : t.muted}
          size={27}
        />
      </View>
      {mission.status !== "scheduled" && (
        <View style={{ alignSelf: "flex-start" }}>
          <Chip label={mission.status.replace("_", " ")} selected={done} />
        </View>
      )}
    </Card>
  );
}
