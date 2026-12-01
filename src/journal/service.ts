import { invokeAuthenticated } from "../services/api";
import { ReflectionSchema } from "./model";
export async function reflect(text: string, date: string, owner: string) {
  if (process.env.EXPO_PUBLIC_AI_MODE !== "remote")
    throw new Error(
      "AI is off in local mode. You can save your reflection privately, or run dev:e2e for real AI.",
    );
  return invokeAuthenticated(
    "interpret-journal",
    { text, date },
    ReflectionSchema,
    owner,
  );
}
