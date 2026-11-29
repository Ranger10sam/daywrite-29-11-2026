import { useState } from "react";
import { Image, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { hasPro, progress } from "../../src/core/engine";
import { localDate } from "../../src/core/schedule";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorText,
  Field,
  Icon,
  Label,
  Progress,
  Screen,
  styles,
  Title,
  useTask,
} from "../../src/components/ui";
import {
  renderAchievementCard,
  shareAchievementCard,
} from "../../src/services/sharing";
import type { AchievementCard } from "../../src/services/sharing";
import { useTheme } from "../../src/theme/useTheme";

export default function ShareAchievement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, entitlement } = useDaywriteStore();
  const journey = data.journeys.find((j) => j.id === id);
  const [achievement, setAchievement] = useState("One meaningful step closer.");
  const [name, setName] = useState("");
  const [includeProgress, setIncludeProgress] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const task = useTask();
  const t = useTheme();
  if (!journey)
    return (
      <Screen back>
        <Empty
          title="Choose a journey"
          description="Share a moment from a saved journey."
        />
      </Screen>
    );
  const card: AchievementCard = {
    title: journey.title,
    achievement,
    includeProgress,
    currentValue: includeProgress ? journey.currentValue : 0,
    targetValue: includeProgress ? journey.targetValue : 0,
    unit: includeProgress ? journey.unit : "",
    date: localDate(),
    displayName: name,
    theme:
      hasPro(entitlement) && data.preferences.theme === "midnight"
        ? "midnight"
        : "mint",
  };
  return (
    <Screen
      back
      title="A moment worth sharing"
      subtitle="Your progress. Only what you choose."
    >
      <Field
        label="Your achievement"
        value={achievement}
        onChangeText={(s) => {
          setAchievement(s);
          setReviewed(false);
        }}
        maxLength={160}
      />
      <Field
        label="Display name (optional)"
        value={name}
        onChangeText={(s) => {
          setName(s);
          setReviewed(false);
        }}
        maxLength={80}
      />
      <Chip
        label={includeProgress ? "Progress included ✓" : "Progress hidden"}
        selected={includeProgress}
        onPress={() => {
          setIncludeProgress(!includeProgress);
          setReviewed(false);
        }}
      />
      <View style={{ marginVertical: 20 }}>
        {preview && reviewed ? (
          <Image
            accessibilityLabel="Your achievement card preview"
            source={{ uri: preview }}
            style={{ width: "100%", aspectRatio: 0.8, borderRadius: 24 }}
            resizeMode="contain"
          />
        ) : (
          <LinearGradient
            colors={[t.secondary, "#FFF9F2"]}
            style={{
              padding: 32,
              borderRadius: 26,
              gap: 24,
              borderWidth: 1,
              borderColor: t.border,
            }}
          >
            <View style={styles.row}>
              <Icon name="leaf-outline" color={t.strong} />
              <Label style={styles.eyebrow}>DAYWRITE · ONE DAY CLOSER</Label>
            </View>
            <Title>{achievement}</Title>
            <Label style={{ fontSize: 21, fontFamily: "Nunito_800ExtraBold" }}>
              {journey.title}
            </Label>
            {includeProgress && (
              <>
                <Progress value={progress(journey)} />
                <Label>
                  {journey.currentValue} / {journey.targetValue} {journey.unit}
                </Label>
              </>
            )}
            <Label muted>
              {name ? `${name} · ` : ""}
              {card.date}
            </Label>
          </LinearGradient>
        )}
      </View>
      <Card>
        <Label muted style={{ fontSize: 13 }}>
          Only the fields in this preview are shared. Private notes,
          reflections, and account details stay private.
        </Label>
      </Card>
      <Button
        label="Preview share card"
        variant="secondary"
        onPress={() =>
          task.run(async () => {
            setPreview(await renderAchievementCard(card));
            setReviewed(true);
          })
        }
      />
      <Button
        label="Share this achievement"
        icon="share-outline"
        disabled={!reviewed || !achievement.trim()}
        loading={task.busy}
        onPress={() =>
          task.run(() => shareAchievementCard(card, preview ?? undefined))
        }
      />
      <ErrorText message={task.error} />
    </Screen>
  );
}
