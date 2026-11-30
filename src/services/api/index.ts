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
    "plan-journey",
    "refresh-missions",
    "analyze-progress",
    "suggest-adaptation",
    "rescue-journey",
    "generate-insight",
  ].includes(endpoint);
  const timer = setTimeout(() => controller.abort(), aiRequest ? 45000 : 20000);
  try {
    const body = z.record(z.string(), z.unknown()).parse(input);
    const { data, error } = await client.functions.invoke(endpoint, {
      body,
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      signal: controller.signal,
    });
    if (error)
      throw new Error(
        "Cloud services are unavailable. Your saved progress remains on this device.",
      );
    return schema.parse(data);
  } finally {
    clearTimeout(timer);
  }
}
