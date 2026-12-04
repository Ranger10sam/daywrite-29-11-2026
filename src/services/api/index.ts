import { z } from "zod";
import { requireSupabase } from "../auth/client";

export async function invokeAuthenticated<T>(
  endpoint: string,
  input: unknown,
  schema: z.ZodType<T>,
  expectedOwnerId?: string,
): Promise<T> {
  const client = requireSupabase();
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) throw new Error("Sign in to use cloud services.");
  if (expectedOwnerId && sessionData.session.user.id !== expectedOwnerId)
    throw new Error(
      "Your account changed. Please retry this action in the current account.",
    );
  const controller = new AbortController();
  const aiRequest = [
    "interpret-update",
    "interpret-journal",
    "summarize-journal",
    "plan-journey",
    "refresh-missions",
    "analyze-progress",
    "suggest-adaptation",
    "rescue-journey",
    "generate-insight",
  ].includes(endpoint);
  const testEmail = endpoint === "journal-delivery" && typeof input === "object" && input !== null &&
    "action" in input && (input.action === "test-email" || input.action === "test-weekly-email");
  const timer = setTimeout(() => controller.abort(), testEmail ? 60000 : aiRequest ? 45000 : 20000);
  try {
    const body = z.record(z.string(), z.unknown()).parse(input);
    const debugUsage = typeof __DEV__ !== "undefined" && __DEV__ &&
      process.env.EXPO_PUBLIC_E2E_TOKEN_USAGE === "true" &&
      (endpoint === "summarize-journal" || (endpoint === "interpret-journal" && body.mode !== "allowance"));
    const { data, error, response } = await client.functions.invoke(endpoint, {
      body,
      headers: { Authorization: `Bearer ${sessionData.session.access_token}`, ...(debugUsage ? { "x-daywrite-usage": "1" } : {}) },
      signal: controller.signal,
    });
    if (debugUsage) {
      const raw = response?.headers.get("x-daywrite-usage");
      let model: string | undefined;
      const counts: Record<string, number> = {};
      try {
        const usage = JSON.parse(raw ?? "null");
        if (typeof usage?.model === "string" && /^[a-zA-Z0-9._:-]{1,100}$/.test(usage.model)) model = usage.model;
        for (const [name, count] of Object.entries({
          input: usage?.prompt_tokens, output: usage?.completion_tokens, total: usage?.total_tokens,
          cachedInput: usage?.prompt_tokens_details?.cached_tokens,
          reasoning: usage?.completion_tokens_details?.reasoning_tokens,
        })) {
          if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) counts[name] = count;
        }
      } catch { /* Diagnostics must never interrupt a reflection. */ }
      console.info("[Daywrite AI usage]", JSON.stringify({
        feature: endpoint === "interpret-journal" ? "moment" : body.mode === "week" ? "weekly recap" :
          body.mode === "combine" ? "daily recap merge" : "daily recap batch",
        status: response?.status, model, tokens: Object.keys(counts).length ? counts : "unavailable",
      }));
    }
    if (error) {
      const context = (error as { context?: Response }).context;
      if (context && typeof context.clone === "function") {
        const messages: Record<string, string> = {
          JOURNAL_WEEK_LIMIT: "Your moment reflection allowance for this week has been used. Check Settings → AI Usage for your next reset. You can still save privately.",
          JOURNAL_DAY_LIMIT: "Your moment reflection allowance for today has been used. Check Settings → AI Usage for your next reset. You can still save privately.",
          JOURNAL_RECAP_LIMIT: "Your recap allowance has been used. Check Settings → AI Usage for your next reset. Your saved recaps are still available.",
          JOURNAL_PRO_REQUIRED: "This reflection requires Daywrite Pro. Your moments and habit history remain available.",
          JOURNAL_CAPACITY: "AI is at capacity today. Your draft is safe and you can save privately.",
          JOURNAL_OFF_TOPIC:
            "This space is for your own life reflections. Write about what happened or how you feel; your draft is safe.",
          AI_API_KEY_MISSING: "The server OpenAI API key is missing.",
          AI_AUTH_FAILED: "OpenAI rejected the server API key.",
          AI_BILLING_REQUIRED:
            "OpenAI API credits or spending limits need attention.",
          AI_RATE_LIMITED:
            "OpenAI is rate limiting requests. Please retry shortly.",
          AI_MODEL_ACCESS:
            "The configured OpenAI model is unavailable to this project.",
          AI_REQUEST_REJECTED:
            "OpenAI rejected the model settings or request format.",
          AI_TIMEOUT: "The AI request timed out. Your draft is safe.",
          AI_RESPONSE_INVALID:
            "The AI response could not be processed. Your draft is safe.",
          AI_PROVIDER_UNAVAILABLE: "OpenAI is temporarily unavailable.",
        };
        let code = "";
        try {
          const body = await context.clone().json();
          if (typeof body.error === "string") code = body.error.split(":")[0];
        } catch {
          /* Gateways may return non-JSON responses. */
        }
        if (endpoint === "journal-delivery" && context.status === 429)
          throw new Error("Wait a minute before repeating this delivery test, or retry later if AI capacity is exhausted.");
        if (messages[code]) throw new Error(`${messages[code]} (${code})`);
        throw new Error(
          context.status === 401
            ? "Your cloud session expired. Sign in again. (HTTP 401)"
            : context.status === 429
              ? "The app's AI allowance or server budget has been reached. (HTTP 429)"
              : `Cloud request failed (HTTP ${context.status}). Check Supabase function logs. Your draft is safe.`,
        );
      }
      throw new Error(
        "Cloud services are unavailable. Your saved progress remains on this device.",
      );
    }
    return schema.parse(data);
  } finally {
    clearTimeout(timer);
  }
}
