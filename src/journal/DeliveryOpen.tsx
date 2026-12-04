import { useEffect, useState } from "react";
import { ActivityIndicator, Platform } from "react-native";
import { z } from "zod";
import { requireSupabase } from "../services/auth/client";
import { DailyReflectionSchema } from "./model";
import { showPricing } from "./Pricing";
import { JAction, JListText, JournalModal, journalStyles as s } from "./ui";

const target = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("reflection"), owner: z.uuid(), id: z.uuid() }),
  z.object({ kind: z.literal("upgrade"), owner: z.uuid() }),
]);
const snapshot = z.object({
  journal_date: z.iso.date(),
  reflection: DailyReflectionSchema,
});

export function DeliveryOpen({ owner }: { owner: string }) {
  const [id, setId] = useState("");
  const [attempt, retry] = useState(0);
  const [row, setRow] = useState<z.infer<typeof snapshot>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    let active = true, remove: (() => void) | undefined;
    let handled = "";
    void import("expo-notifications").then((n) => {
      if (!active) return;
      const open = (
        r: import("expo-notifications").NotificationResponse | null,
      ) => {
        if (!r || r.actionIdentifier !== n.DEFAULT_ACTION_IDENTIFIER) return;
        const req = r.notification.request;
        if (handled === req.identifier) return;
        const trigger = req.trigger as {
          remoteMessage?: { data?: Record<string, unknown> };
        } | null;
        const candidates = [req.content.data, trigger?.remoteMessage?.data];
        for (const data of candidates) {
          if (!data) continue;
          let value: unknown = data;
          if (typeof data.body === "string") {
            try {
              value = JSON.parse(data.body);
            } catch {
              continue;
            }
          }
          const parsed = target.safeParse(value);
          if (!parsed.success || parsed.data.owner !== owner) continue;
          handled = req.identifier;
          if (parsed.data.kind === "upgrade") showPricing();
          else {
            setRow(undefined);
            setError(false);
            setId(parsed.data.id);
            retry((n) => n + 1);
          }
          n.clearLastNotificationResponse();
          break;
        }
      };
      const sub = n.addNotificationResponseReceivedListener(open);
      remove = () => sub.remove();
      open(n.getLastNotificationResponse());
    }).catch(() => console.warn("Notification tap handler unavailable."));
    return () => {
      active = false;
      remove?.();
    };
  }, [owner]);
  useEffect(() => {
    if (!id) return;
    let active = true;
    void (async () => {
      const result = await requireSupabase().from(
        "journal_delivered_reflections",
      ).select("journal_date,reflection")
        .eq("id", id).eq("owner_id", owner).abortSignal(
          AbortSignal.timeout(10000),
        ).single();
      if (result.error) throw result.error;
      const parsed = snapshot.parse(result.data);
      if (active) setRow(parsed);
    })().catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
    };
  }, [id, owner, attempt]);
  if (!id) return null;
  return (
    <JournalModal title="Your daily reflection" onClose={() => setId("")}>
      {row
        ? (
          <>
            <JListText>{row.journal_date}</JListText>
            <JListText>{row.reflection.summary}</JListText>
            <JListText style={s.heading}>For tomorrow</JListText>
            <JListText>{row.reflection.suggestion}</JListText>
          </>
        )
        : error
        ? (
          <>
            <JListText>
              Couldn’t load this reflection. Check your connection and try
              again.
            </JListText>
            <JAction
              label="Try again"
              onPress={() => {
                setError(false);
                retry((n) => n + 1);
              }}
            />
          </>
        )
        : <ActivityIndicator />}
    </JournalModal>
  );
}
