import {
  ProposalSchema,
  CompanionSchema,
  type Companion,
} from "../core/companion-schema";
import { interpretMock } from "../core/companion-intake";
import { invokeAuthenticated } from "./api";
import { getSupabase } from "./auth/client";
import { z } from "zod";
import { validateCompanion } from "../core/companion";

export async function interpretUpdate(
  text: string,
  c: Companion,
  ownerId: string,
  today: string,
  selectedId?: string,
  allowSensitive = false,
) {
  if (process.env.EXPO_PUBLIC_AI_MODE !== "remote")
    return interpretMock(text, c, ownerId, today, selectedId);
  if (
    !allowSensitive &&
    /\b(mood|exhausted|depressed|anxious|stress|sad|tired|feeling|feel)\b/i.test(
      text,
    )
  )
    throw new Error(
      "This message may include wellbeing details. Permit AI processing below, or use a private manual check-in.",
    );
  // Text is explicitly submitted by the user; never attach private journal history by default.
  const context = {
    ...c,
    history: [],
    checkIns: c.settings.shareCheckInsWithAI ? c.checkIns.slice(-7) : [],
    activities: c.activities.slice(-30).map((a) => ({ ...a, note: "" })),
  };
  const proposal = await invokeAuthenticated(
    "interpret-update",
    { text, context, today, selectedId, allowSensitive },
    ProposalSchema,
    ownerId,
  );
  return {
    ...proposal,
    operations: proposal.operations.map((op) =>
      op.type === "activity" && !c.settings.retainTranscript
        ? { ...op, value: { ...op.value, note: "" } }
        : op,
    ),
  };
}
export async function syncCompanion(
  c: Companion,
  ownerId: string,
): Promise<Companion> {
  const client = getSupabase();
  if (!client) return c;
  const priorSession = await client.auth.getSession();
  if (priorSession.data.session?.user.id !== ownerId)
    throw new Error(
      "Sign in to the current account before syncing this roadmap.",
    );
  const { data, error } = await client.rpc("sync_companion_workspace", {
    p_expected: c.serverVersion,
    p_workspace: c.dirty
      ? {
          ...c,
          history: [],
          checkIns: [],
          activities: c.activities.map((a) => ({ ...a, note: "" })),
          settings: {
            ...c.settings,
            shareCheckInsWithAI: false,
            retainTranscript: false,
          },
        }
      : null,
  });
  if (error)
    throw new Error(
      "Roadmap sync needs attention. Local progress is safe; verify the companion migration is deployed.",
    );
  const result = z
    .object({
      version: z.number().int(),
      conflict: z.boolean(),
      workspace: CompanionSchema.nullable(),
    })
    .parse(data);
  if (result.conflict)
    throw new Error(
      "Your roadmap changed on another device. Export a backup before resolving the cloud workspace conflict.",
    );
  if (result.workspace) validateCompanion(result.workspace);
  const session = await client.auth.getSession();
  if (session.data.session?.user.id !== ownerId)
    throw new Error("Your account changed.");
  return result.workspace
    ? {
        ...result.workspace,
        serverVersion: result.version,
        dirty: false,
        checkIns: c.checkIns,
        activities: result.workspace.activities.map((a) => ({
          ...a,
          note: c.activities.find((local) => local.id === a.id)?.note ?? "",
        })),
        history: c.dirty || result.version === c.serverVersion ? c.history : [],
        settings: {
          ...result.workspace.settings,
          shareCheckInsWithAI: c.settings.shareCheckInsWithAI,
          retainTranscript: c.settings.retainTranscript,
        },
      }
    : { ...c, serverVersion: result.version, dirty: false };
}
export async function readCloudCompanion(ownerId: string): Promise<{
  version: number;
  workspace: Companion | null;
}> {
  const client = getSupabase();
  if (!client) throw new Error("Enable real authentication to use cloud sync.");
  if ((await client.auth.getSession()).data.session?.user.id !== ownerId)
    throw new Error("Your account changed.");
  const { data, error } = await client.rpc("sync_companion_workspace", {
    p_expected: 0,
    p_workspace: null,
  });
  if (error)
    throw new Error(
      "The cloud roadmap could not be read. Your local roadmap is unchanged.",
    );
  const result = z
    .object({
      version: z.number().int(),
      workspace: CompanionSchema.nullable(),
    })
    .parse(data);
  if (result.workspace) validateCompanion(result.workspace);
  if ((await client.auth.getSession()).data.session?.user.id !== ownerId)
    throw new Error("Your account changed.");
  return result;
}
