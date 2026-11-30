import { View } from "react-native";
import { router } from "expo-router";
import { journeyInsights } from "../../src/core/insights";
import { measurableMilestones } from "../../src/core/measurement";
import type { DaywriteData, Journey } from "../../src/core/types";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { analytics, hasPro } from "../../src/core/engine";
import {
  Button,
  Card,
  Empty,
  Label,
  Progress,
  Screen,
  Section,
  styles,
  Title,
} from "../../src/components/ui";
import { useTheme } from "../../src/theme/useTheme";
import { formatNumber } from "../../src/components/journey";

export default function Insights() {
  const { data, entitlement } = useDaywriteStore();
  const stats = analytics(data);
  const t = useTheme();
  const max = Math.max(1, ...stats.week.map((d) => d.planned));
  const pro = hasPro(entitlement);
  return (
    <Screen
      title="Look how far you’ve come"
      subtitle="Small steps. A bigger picture."
    >
      <Card style={{ backgroundColor: t.secondary }}>
        <Label style={styles.eyebrow}>YOUR JOURNEY, SO FAR</Label>
        <Title>{stats.completed} meaningful steps</Title>
        <Label muted>
          {stats.minutes} minutes invested in what matters to you.
        </Label>
      </Card>
      <View style={[styles.row, { marginTop: 14 }]}>
        <Card style={{ flex: 1, padding: 16 }}>
          <Label muted style={{ fontSize: 12 }}>
            Goal progress
          </Label>
          <Title small>{Math.round(stats.averageProgress)}%</Title>
          <Label muted style={{ fontSize: 11 }}>
            Average of your goals
          </Label>
        </Card>
        <Card style={{ flex: 1, padding: 16 }}>
          <Label muted style={{ fontSize: 12 }}>
            Session adherence
          </Label>
          <Title small>{Math.round(stats.adherence)}%</Title>
          <Label muted style={{ fontSize: 11 }}>
            {stats.completed} / {stats.scheduled} due sessions
          </Label>
        </Card>
      </View>
      <Section title="A week of showing up" />
      <Card>
        <View
          style={{
            height: 155,
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {stats.week.map((day) => (
            <View
              key={day.date}
              accessible
              accessibilityLabel={`${day.date}: ${day.completed} completed of ${day.planned} scheduled sessions`}
              style={{
                flex: 1,
                alignItems: "center",
                height: "100%",
                justifyContent: "flex-end",
                gap: 6,
              }}
            >
              <Label muted style={{ fontSize: 11 }}>
                {day.completed}/{day.planned}
              </Label>
              <View
                style={{
                  width: "80%",
                  height: Math.max(4, (day.planned / max) * 105),
                  backgroundColor: t.secondary,
                  borderRadius: 9,
                  justifyContent: "flex-end",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    height: day.planned
                      ? `${(day.completed / day.planned) * 100}%`
                      : "0%",
                    backgroundColor: t.strong,
                    borderRadius: 9,
                  }}
                />
              </View>
              <Label muted style={{ fontSize: 11 }}>
                {new Date(`${day.date}T12:00:00Z`).toLocaleDateString(
                  undefined,
                  { weekday: "narrow", timeZone: "UTC" },
                )}
              </Label>
            </View>
          ))}
        </View>
        <Label muted style={{ fontSize: 12, marginTop: 12 }}>
          Filled bars show completed sessions. Full bar height shows scheduled
          sessions.
        </Label>
      </Card>
      <Section title="Every goal has its own story" />
      {data.journeys.map((j) => (
        <Card key={j.id} style={{ marginBottom: 10 }}>
          <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>{j.title}</Label>
          <Label muted>
            {formatNumber(j.currentValue)} / {formatNumber(j.targetValue)}{" "}
            {j.unit}
          </Label>
          <Progress value={(j.currentValue / j.targetValue) * 100} />
          <Label muted style={{ fontSize: 12 }}>
            {measurableMilestones(j).filter((m) => m.completed).length} of{" "}
            {measurableMilestones(j).length} milestones reached
          </Label>
        </Card>
      ))}
      {!data.journeys.length && (
        <Empty
          icon="stats-chart-outline"
          title="Your story is still unfolding"
          description="Your real progress will appear here as you take your first steps."
        />
      )}
      {pro && data.journeys.length > 0 && (
        <>
          <Section title="Your deeper patterns" />
          <Label muted style={{ fontSize: 12, marginBottom: 12 }}>
            Comparisons stay within each goal’s own unit. Session patterns use
            recorded sessions over the last 28 days.
          </Label>
          {data.journeys.map((journey) => (
            <JourneyDeepInsights
              key={journey.id}
              data={data}
              journey={journey}
            />
          ))}
        </>
      )}
      {!pro && data.journeys.length > 0 && (
        <Card style={{ marginTop: 20, backgroundColor: t.secondary }}>
          <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
            A deeper look, when you need it
          </Label>
          <Label muted>
            Pro adds pace comparisons, activity patterns and estimates grounded
            in your recorded work.
          </Label>
          <Button
            label="Explore Daywrite Pro"
            variant="ghost"
            onPress={() => router.push("/subscription")}
          />
        </Card>
      )}
      <Card style={{ marginTop: 20 }}>
        <Label style={{ fontFamily: "Nunito_700Bold" }}>
          Progress is more than a perfect calendar.
        </Label>
        <Label muted style={{ fontSize: 13 }}>
          Your work stays with you on rest days, missed days, and fresh starts.
        </Label>
      </Card>
    </Screen>
  );
}

const weekdayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
function JourneyDeepInsights({
  data,
  journey,
}: {
  data: DaywriteData;
  journey: Journey;
}) {
  const insight = journeyInsights(data, journey);
  const t = useTheme();
  const nextMilestone = measurableMilestones(journey)
    .filter((m) => m.targetValue > journey.currentValue)
    .sort((a, b) => a.targetValue - b.targetValue)[0];
  return (
    <Card style={{ marginBottom: 14, gap: 12 }}>
      <Label style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 20 }}>
        {journey.title}
      </Label>
      <View style={{ gap: 4 }}>
        <Label style={{ fontFamily: "Nunito_700Bold" }}>
          Your progress and your plan
        </Label>
        <Label muted>
          Recorded: {formatNumber(journey.currentValue)} {journey.unit}
        </Label>
        <Label muted>
          Current plan benchmark: {formatNumber(insight.plannedByToday)}{" "}
          {journey.unit} by today
        </Label>
        <Label style={{ color: t.strong }}>
          {formatNumber(Math.abs(insight.paceDifference))} {journey.unit}{" "}
          {insight.paceDifference >= 0 ? "ahead of" : "below"} that benchmark
        </Label>
        <Label muted style={{ fontSize: 12 }}>
          The benchmark distributes the original target across your current
          schedule. Plan edits change this reference; it is separate from
          session adherence.
        </Label>
      </View>
      <View style={{ height: 1, backgroundColor: t.border }} />
      <Label style={{ fontFamily: "Nunito_700Bold" }}>
        Two weeks, one goal
      </Label>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Label muted>Last 7 days</Label>
        <Label>
          {formatNumber(insight.thisWeek)} {journey.unit}
        </Label>
      </View>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Label muted>Previous 7 days</Label>
        <Label>
          {formatNumber(insight.previousWeek)} {journey.unit}
        </Label>
      </View>
      <Label muted style={{ fontSize: 13 }}>
        {insight.previousWeek > 0
          ? `${insight.weekDifference >= 0 ? "+" : "−"}${formatNumber(Math.abs(insight.weekDifference))} ${journey.unit} (${insight.weekChangePercent! >= 0 ? "+" : ""}${Math.round(insight.weekChangePercent!)}%) compared with the prior week.`
          : "A percentage comparison will appear once both weeks have recorded progress."}
      </Label>
      <View style={{ height: 1, backgroundColor: t.border }} />
      <Label style={{ fontFamily: "Nunito_700Bold" }}>
        When your plan fits
      </Label>
      {insight.strongestDay ? (
        <Label muted>
          {weekdayNames[insight.strongestDay.day]} has your strongest recorded
          completion rate: {insight.strongestDay.completed} of{" "}
          {insight.strongestDay.scheduled} sessions (
          {Math.round(insight.strongestDay.adherence!)}%).
        </Label>
      ) : (
        <Label muted>
          Record at least two sessions on the same weekday to start comparing
          activity days.
        </Label>
      )}
      {insight.missedSlots.length > 0 ? (
        insight.missedSlots.slice(0, 2).map((slot) => (
          <Label
            muted
            key={`${slot.time}:${slot.timezone}`}
            style={{ fontSize: 13 }}
          >
            {slot.time} ({slot.timezone}): {slot.missed} of {slot.scheduled}{" "}
            earlier sessions were skipped or missed. Consider reviewing that
            time if it no longer fits.
          </Label>
        ))
      ) : (
        <Label muted style={{ fontSize: 13 }}>
          No repeated missed-time pattern appears in your recorded sessions.
        </Label>
      )}
      <View style={{ height: 1, backgroundColor: t.border }} />
      <Label style={{ fontFamily: "Nunito_700Bold" }}>
        Time that works for you
      </Label>
      {insight.timedSessions >= 2 ? (
        <>
          <Label muted>
            Typical recorded session: {formatNumber(insight.medianMinutes!)}{" "}
            minutes (median).
          </Label>
          <Label muted style={{ fontSize: 13 }}>
            Average actual time: {formatNumber(insight.averageActualMinutes!)}{" "}
            min · average planned time for those sessions:{" "}
            {formatNumber(insight.averagePlannedMinutes!)} min ·{" "}
            {insight.timedSessions} recorded sessions.
          </Label>
        </>
      ) : (
        <Label muted>
          Record actual time for at least two sessions to see duration patterns.
        </Label>
      )}
      <View style={{ height: 1, backgroundColor: t.border }} />
      <Label style={{ fontFamily: "Nunito_700Bold" }}>
        A thoughtful estimate
      </Label>
      {journey.currentValue >= journey.targetValue ? (
        <Label muted>
          Your measured goal is complete. Take a moment to appreciate that work.
        </Label>
      ) : insight.estimatedCompletion ? (
        <>
          <Label style={{ color: t.strong }}>
            At your recent pace: around {insight.estimatedCompletion}
          </Label>
          <Label muted style={{ fontSize: 13 }}>
            Based on {insight.workDays} distinct work dates over{" "}
            {insight.observedDays} calendar days (
            {formatNumber(insight.actualRate)} {journey.unit}/day). This
            estimate can change as your real life changes.
          </Label>
        </>
      ) : (
        <Label muted>
          An estimate needs progress on at least three distinct dates within the
          last 28 days. Very sparse or distant projections are withheld.
        </Label>
      )}
      {nextMilestone && (
        <Label muted style={{ fontSize: 13 }}>
          Next milestone: {nextMilestone.title} ·{" "}
          {formatNumber(nextMilestone.targetValue)} {journey.unit}
        </Label>
      )}
      <Button
        label="Review this journey"
        variant="ghost"
        onPress={() => router.push(`/journey/${journey.id}`)}
      />
    </Card>
  );
}
