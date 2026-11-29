import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { localDate, addDays } from "../../src/core/schedule";
import {
  Button,
  Card,
  Empty,
  Icon,
  Label,
  Progress,
  Screen,
  Section,
  styles,
  Title,
} from "../../src/components/ui";
import { JourneyCard, MissionCard } from "../../src/components/journey";
import { useTheme } from "../../src/theme/useTheme";

export default function Today() {
  const { data, syncStatus } = useDaywriteStore();
  const t = useTheme();
  const today = localDate(new Date(), data.preferences.timezone);
  const missions = data.missions.filter(
    (m) =>
      m.date === today &&
      m.status !== "rescheduled" &&
      data.journeys.some((j) => j.id === m.journeyId && j.status === "active"),
  );
  const done = missions.filter((m) => m.status === "completed").length;
  const active = data.journeys.filter((j) => j.status === "active");
  const name = data.preferences.displayName;
  const currentDate = new Date(`${today}T12:00:00Z`);
  return (
    <Screen>
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", marginBottom: 22 },
        ]}
      >
        <View style={styles.row}>
          <View
            style={[
              styles.iconDisc,
              {
                backgroundColor: t.primary,
                height: 39,
                width: 39,
                borderRadius: 13,
              },
            ]}
          >
            <Icon name="leaf" size={21} color={t.onPrimary} />
          </View>
          <Label
            style={{
              fontSize: 21,
              fontFamily: "Nunito_800ExtraBold",
              letterSpacing: -0.7,
            }}
          >
            daywrite<Label style={{ color: t.strong }}> .</Label>
          </Label>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open calendar"
          onPress={() => router.push("/calendar")}
          style={[
            styles.iconButton,
            {
              backgroundColor: t.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: t.border,
            },
          ]}
        >
          <Icon name="calendar-outline" />
        </Pressable>
      </View>
      <Label muted style={styles.eyebrow}>
        {currentDate.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
          timeZone: "UTC",
        })}
      </Label>
      <Title>
        {name ? `A little closer, ${name}.` : "A little closer, every day."}
      </Title>
      <Label muted style={{ marginTop: 5, marginBottom: 22 }}>
        Big things grow from small, meaningful steps.
      </Label>
      <LinearGradient
        colors={[t.secondary, t.background]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          padding: 24,
          borderRadius: 26,
          borderColor: t.border,
          borderWidth: 1,
          overflow: "hidden",
        }}
      >
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 8 }}>
            <Label style={[styles.eyebrow, { color: t.strong }]}>
              YOUR DAILY MOMENTUM
            </Label>
            <Label
              style={{
                fontFamily: "Nunito_800ExtraBold",
                fontSize: 25,
                lineHeight: 32,
              }}
            >
              {done > 0
                ? "Look at you, moving forward."
                : "One meaningful step is enough."}
            </Label>
            <Label muted style={{ fontSize: 13 }}>
              {missions.length
                ? `${done} of ${missions.length} sessions complete today`
                : "Make a little room for what matters."}
            </Label>
          </View>
          <View
            style={{
              height: 70,
              width: 70,
              borderRadius: 35,
              borderWidth: 5,
              borderColor: t.primary,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.surface,
            }}
          >
            <Label style={{ fontSize: 23, fontFamily: "Nunito_800ExtraBold" }}>
              {done}
              <Label muted style={{ fontSize: 13 }}>
                /{missions.length}
              </Label>
            </Label>
          </View>
        </View>
        {missions.length > 0 && (
          <View style={{ marginTop: 18 }}>
            <Progress value={(done / missions.length) * 100} />
          </View>
        )}
      </LinearGradient>
      <View
        style={[styles.row, { justifyContent: "space-between", marginTop: 22 }]}
      >
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(today, i - 3);
          const selected = date === today;
          const hasMission = data.missions.some(
            (m) => m.date === date && m.status === "completed",
          );
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={`Open ${date} in calendar`}
              onPress={() =>
                router.push({ pathname: "/calendar", params: { date } })
              }
              style={{
                alignItems: "center",
                gap: 5,
                paddingVertical: 12,
                width: "12%",
                borderRadius: 18,
                backgroundColor: selected ? t.strong : "transparent",
              }}
            >
              <Label
                style={{ fontSize: 11, color: selected ? t.surface : t.muted }}
              >
                {new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
                  weekday: "narrow",
                  timeZone: "UTC",
                })}
              </Label>
              <Label
                style={{
                  fontFamily: "Nunito_800ExtraBold",
                  color: selected ? t.surface : t.text,
                }}
              >
                {Number(date.slice(-2))}
              </Label>
              <View
                style={{
                  width: 4,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: hasMission
                    ? selected
                      ? t.surface
                      : t.strong
                    : "transparent",
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <Section
        title="Your next small steps"
        action="Calendar"
        onPress={() => router.push("/calendar")}
      />
      {missions.length ? (
        missions.map((m) => (
          <MissionCard
            key={m.id}
            mission={m}
            journey={data.journeys.find((j) => j.id === m.journeyId)}
          />
        ))
      ) : (
        <Empty
          title={active.length ? "Room to recharge" : "Your story starts here"}
          description={
            active.length
              ? "No sessions scheduled today. Rest is part of the plan. You can still log progress in any journey."
              : "Create a goal you care about. We’ll help turn it into a practical, personal plan."
          }
          action={active.length ? "View journeys" : "Create your first journey"}
          onPress={() =>
            router.push(active.length ? "/(tabs)/journeys" : "/journey/new")
          }
        />
      )}
      <Card style={{ backgroundColor: t.secondary, marginTop: 12 }}>
        <View style={styles.row}>
          <Icon name="heart-outline" color={t.strong} />
          <View style={{ flex: 1 }}>
            <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
              Life happened? There’s a way forward.
            </Label>
            <Label muted style={{ fontSize: 13 }}>
              A gentler plan, with all your progress kept.
            </Label>
          </View>
        </View>
        <Button
          label="Explore Rescue Mode"
          variant="ghost"
          onPress={() =>
            active[0]
              ? router.push(`/rescue/${active[0].id}`)
              : router.push("/journey/new")
          }
        />
      </Card>
      <Section
        title="Growing with you"
        action="All journeys"
        onPress={() => router.push("/(tabs)/journeys")}
      />
      {active.slice(0, 2).map((j) => (
        <JourneyCard key={j.id} journey={j} />
      ))}
      <View style={[styles.row, { justifyContent: "center", marginTop: 18 }]}>
        <Icon name="cloud-done-outline" size={14} color={t.muted} />
        <Label muted style={{ fontSize: 11 }}>
          {syncStatus} · one day closer
        </Label>
      </View>
    </Screen>
  );
}
