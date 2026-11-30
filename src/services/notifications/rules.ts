import { wallClockInstant } from "../../core/time";
import { measurableMilestones } from "../../core/measurement";
import type { Journey, Mission, Preferences } from "../../core/types";
import { localDate } from "../../core/schedule";
import type { Companion } from "../../core/companion-schema";
import { nextSteps } from "../../core/companion";
export { wallClockInstant } from "../../core/time";

export function inQuietHours(
  time: string,
  start: string,
  end: string,
): boolean {
  if (start === end) return false;
  return start < end
    ? time >= start && time < end
    : time >= start || time < end;
}
export interface ReminderCandidate {
  id: string;
  at: Date;
  title: string;
  body: string;
  url: string;
  category: keyof Preferences["reminderCategories"];
}
export function reminderCandidates(
  journeys: Journey[],
  missions: Mission[],
  preferences: Preferences,
  now = new Date(),
  companion?: Companion,
): ReminderCandidate[] {
  if (!preferences.notifications) return [];
  const today = localDate(now, preferences.timezone);
  const candidates: ReminderCandidate[] = [];
  for (const mission of missions) {
    if (
      !["scheduled", "partial", "in_progress"].includes(mission.status) ||
      mission.date < today
    )
      continue;
    const journey = journeys.find(
      (j) => j.id === mission.journeyId && j.status === "active",
    );
    if (!journey) continue;
    // Generated occurrences already encode rest days; explicit reschedules
    // remain reminders even if their new day would normally be a rest day.
    const at = wallClockInstant(
      mission.date,
      journey.schedule.time,
      journey.schedule.timezone,
    );
    if (at && at > now)
      candidates.push({
        id: `daywrite:mission:${mission.id}`,
        at,
        title: "A small step is waiting",
        body: `${mission.title} · ${mission.minutes} minutes. Move it if today needs something different.`,
        url: `daywrite://mission/${mission.id}`,
        category: "mission",
      });
  }
  const summary = wallClockInstant(
    today,
    preferences.reminderTime,
    preferences.timezone,
  );
  if (summary && summary > now) {
    const incomplete = missions.filter(
      (m) =>
        m.date === today &&
        ["scheduled", "partial", "in_progress"].includes(m.status) &&
        journeys.some((j) => j.id === m.journeyId && j.status === "active"),
    );
    if (incomplete.length)
      candidates.push({
        id: `daywrite:incomplete:${today}`,
        at: summary,
        title: "Make room for what matters",
        body: "Your remaining steps can be completed, made smaller, or moved. Every bit of progress counts.",
        url: "daywrite://calendar",
        category: "incomplete",
      });
    if (new Date(`${today}T12:00:00Z`).getUTCDay() === 0 && journeys.length)
      candidates.push({
        id: `daywrite:reflection:${today}`,
        at: summary,
        title: "A moment to reflect",
        body: "What worked this week? Bring one useful lesson into the next.",
        url: "daywrite://insights",
        category: "reflection",
      });
    const missed = missions.filter(
      (m) => m.date < today && ["scheduled", "in_progress"].includes(m.status),
    );
    if (missed.length >= 3 && missed[0])
      candidates.push({
        id: `daywrite:rescue:${today}`,
        at: summary,
        title: "Your plan can change with you",
        body: "Rescue Mode can help you find a gentler next step while keeping your progress.",
        url: `daywrite://journey/${missed[0].journeyId}`,
        category: "rescue",
      });
    if (missions.some((m) => m.date === today && m.status === "completed"))
      candidates.push({
        id: `daywrite:celebration:${today}`,
        at: summary,
        title: "One day closer",
        body: "You made meaningful progress today. Take a moment to acknowledge it.",
        url: "daywrite://insights",
        category: "celebration",
      });
    const nearMilestone = journeys.find(
      (j) =>
        j.status === "active" &&
        measurableMilestones(j).some(
          (m) =>
            !m.completed &&
            m.targetValue > j.currentValue &&
            j.currentValue / m.targetValue >= 0.9,
        ),
    );
    if (nearMilestone)
      candidates.push({
        id: `daywrite:milestone:${today}`,
        at: summary,
        title: "A milestone is getting closer",
        body: `Your next ${nearMilestone.category} milestone is within reach. Keep the pace that works for you.`,
        url: `daywrite://journey/${nearMilestone.id}`,
        category: "milestone",
      });
  }
  // Maximum one nudge per local day across categories, in addition to session
  // reminders, and a bounded seven-day horizon for OS scheduling limits.
  const usedDays = new Set<string>();
  if (
    companion &&
    summary &&
    summary > now &&
    nextSteps(
      companion,
      today,
      missions
        .filter(
          (m) =>
            m.date === today &&
            !["completed", "skipped", "rescheduled"].includes(m.status) &&
            journeys.some((j) => j.id === m.journeyId && j.status === "active"),
        )
        .reduce((s, m) => s + m.minutes, 0),
    ).steps.some((s) => s.minutes > 0)
  ) {
    candidates.push({
      id: `daywrite:companion:${today}`,
      at: summary,
      title: "A step, if it fits today",
      body:
        companion.settings.coaching === "minimal"
          ? "Review your next step."
          : "Your roadmap is here when you are ready. Choose a step or give yourself some space.",
      url: "daywrite://",
      category: "reflection",
    });
  }
  return candidates
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .filter((candidate) => {
      if (
        !preferences.reminderCategories[candidate.category] ||
        candidate.at.getTime() - now.getTime() > 7 * 86400000
      )
        return false;
      const clock = new Intl.DateTimeFormat("en-GB", {
        timeZone: preferences.timezone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(candidate.at);
      if (
        inQuietHours(
          clock,
          preferences.quietHours.start,
          preferences.quietHours.end,
        )
      )
        return false;
      if (candidate.category !== "mission") {
        const key = localDate(candidate.at, preferences.timezone);
        if (usedDays.has(key)) return false;
        usedDays.add(key);
      }
      return true;
    })
    .slice(0, 48);
}
