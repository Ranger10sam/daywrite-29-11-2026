export const analyticsEvents = [
  "onboarding_started",
  "onboarding_completed",
  "journey_created",
  "mission_completed",
  "mission_skipped",
  "mission_rescheduled",
  "rescue_mode_opened",
  "rescue_plan_accepted",
  "milestone_completed",
  "widget_used",
  "trial_started",
  "subscription_activated",
  "subscription_cancelled",
] as const;
export type AnalyticsEvent = (typeof analyticsEvents)[number];
type PostHogClient = import("posthog-react-native").default;
let client: PostHogClient | null = null;
let consent = false;
// Deliberately no free text, names, descriptions, IDs, notes, prompts, or emails.
export function sanitizeAnalytics(
  properties: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  const enums: Record<string, readonly string[]> = {
    category: [
      "fitness",
      "learning",
      "reading",
      "creativity",
      "career",
      "personal",
      "custom",
    ],
    source: ["rules", "remote", "widget", "manual"],
    tier: ["free", "pro"],
    period: ["monthly", "yearly"],
  };
  for (const [key, value] of Object.entries(properties)) {
    if (enums[key] && typeof value === "string" && enums[key].includes(value))
      safe[key] = value;
    if (
      ["count", "minutes"].includes(key) &&
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 1000000
    )
      safe[key] = value;
  }
  return safe;
}
export const analyticsService = {
  async setConsent(enabled: boolean): Promise<void> {
    consent = enabled;
    if (!enabled) {
      await client?.optOut();
      return;
    }
    const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
    if (!key) return;
    if (!client) {
      const { default: PostHog } = await import("posthog-react-native");
      client = new PostHog(key, {
        host:
          process.env.EXPO_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
        defaultOptIn: false,
        captureAppLifecycleEvents: false,
        enableSessionReplay: false,
        preloadFeatureFlags: false,
        personProfiles: "never",
      });
    }
    if (consent) await client.optIn();
  },
  capture(
    event: AnalyticsEvent,
    properties: Record<string, unknown> = {},
  ): void {
    if (consent && client && analyticsEvents.includes(event))
      client.capture(event, sanitizeAnalytics(properties));
  },
  async reset(): Promise<void> {
    await client?.reset();
  },
};
