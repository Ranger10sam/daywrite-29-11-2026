export type Category =
  | "fitness"
  | "learning"
  | "reading"
  | "creativity"
  | "career"
  | "personal"
  | "custom";
export type JourneyStatus = "active" | "paused" | "completed" | "archived";
export type Measurement =
  | "quantity"
  | "duration"
  | "distance"
  | "completion"
  | "modules"
  | "frequency"
  | "custom";
export type Difficulty = "gentle" | "balanced" | "focused";
export interface Schedule {
  kind: "daily" | "weekdays" | "everyN" | "weeklyFrequency" | "dates";
  weekdays: number[];
  everyN: number;
  weeklyFrequency: number;
  dates: string[];
  restDays: number[];
  breaks: { start: string; end: string }[];
  time: string;
  timezone: string;
}
export interface Milestone {
  id: string;
  title: string;
  targetValue: number;
  weight: number;
  completed: boolean;
}
export interface Journey {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  category: Category;
  status: JourneyStatus;
  startDate: string;
  targetDate: string;
  initialValue: number;
  currentValue: number;
  targetValue: number;
  unit: string;
  measurement: Measurement;
  difficulty: Difficulty;
  sessionMinutes: number;
  sessionQuantity?: number;
  schedule: Schedule;
  milestones: Milestone[];
  createdAt: string;
  updatedAt: string;
  version: number;
}
export type JourneyInput = Pick<
  Journey,
  | "title"
  | "description"
  | "category"
  | "startDate"
  | "targetDate"
  | "currentValue"
  | "targetValue"
  | "unit"
  | "measurement"
  | "difficulty"
  | "sessionMinutes"
  | "schedule"
>;
export interface Mission {
  id: string;
  journeyId: string;
  title: string;
  description: string;
  date: string;
  originalDate: string;
  minutes: number;
  quantity: number;
  unit: string;
  status:
    | "scheduled"
    | "in_progress"
    | "partial"
    | "completed"
    | "skipped"
    | "rescheduled";
  actualValue: number;
  actualMinutes: number;
  reflection: string;
  source: "rules" | "remote";
  updatedAt: string;
  version: number;
  moveHistory?: {
    id: string;
    from: string;
    to: string;
    reason: string;
    createdAt: string;
  }[];
  retiredBySchedule?: boolean;
  scheduledTime?: string;
  timezone?: string;
}
export interface ProgressEntry {
  id: string;
  journeyId: string;
  missionId?: string;
  value: number;
  minutes: number;
  date: string;
  createdAt: string;
  reason: string;
}
export interface Note {
  id: string;
  journeyId: string;
  text: string;
  kind: "reflection" | "obstacle" | "win" | "lesson" | "note";
  mood?: "low" | "okay" | "great";
  excludeFromAI: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
}
export interface Preferences {
  onboarded: boolean;
  displayName: string;
  theme: "mint" | "midnight" | "sunrise" | "sage" | "aurora";
  appearance?: "system" | "light" | "dark";
  journalSummaryConsent?: boolean;
  journalWeeklyConsent?: boolean;
  reducedMotion: boolean;
  analyticsConsent: boolean;
  personalization: boolean;
  timezone: string;
  weekStartsOn: 0 | 1;
  planningTime: string;
  reminderTime: string;
  coachingStyle: "gentle" | "direct";
  notifications: boolean;
  reminderCategories: {
    mission: boolean;
    incomplete: boolean;
    milestone: boolean;
    reflection: boolean;
    rescue: boolean;
    celebration: boolean;
  };
  quietHours: { start: string; end: string };
  freeEditableJourneyIds: string[];
  widgetJourneyId: string | null;
  dismissedRecommendationKeys: string[];
}
export type RescueKind = "extend" | "gradual" | "lighter" | "rebuild" | "pause";
export interface RescueOption {
  kind: RescueKind;
  title: string;
  explanation: string;
  before: string;
  after: string;
  feasible: boolean;
  patch: Partial<
    Pick<
      Journey,
      | "targetDate"
      | "sessionMinutes"
      | "sessionQuantity"
      | "status"
      | "schedule"
    >
  >;
}
export interface PlanRevision {
  id: string;
  journeyId: string;
  kind: string;
  before: Journey;
  after: Journey;
  createdAt: string;
  revertedAt?: string;
}
export interface OutboxOperation {
  id: string;
  entity:
    | "journeys"
    | "mission_occurrences"
    | "progress_entries"
    | "journey_notes"
    | "user_preferences"
    | "plan_revisions";
  entityId: string;
  kind: "upsert" | "delete";
  payload: unknown;
  baseVersion: number;
  attempts: number;
  nextAttemptAt: string;
  status: "pending" | "conflict";
  error?: string;
  serverRecord?: unknown;
}
export interface DaywriteData {
  companion?: import("./companion-schema").Companion;
  schemaVersion: 1 | 2;
  ownerId: string;
  journeys: Journey[];
  missions: Mission[];
  progressEntries: ProgressEntry[];
  notes: Note[];
  revisions: PlanRevision[];
  preferences: Preferences;
  preferencesVersion?: number;
  syncCursor?: string;
  syncTombstoneVersions?: Record<string, number>;
  outbox: OutboxOperation[];
  updatedAt: string;
}
export interface Entitlement {
  pro: boolean;
  expiresAt: string | null;
  source: "server" | "none";
  verifiedAt: string | null;
}
export interface Adaptation {
  kind: "shorter" | "recovery" | "maintain" | "reschedule";
  title: string;
  explanation: string;
  suggestedMinutes?: number;
}
