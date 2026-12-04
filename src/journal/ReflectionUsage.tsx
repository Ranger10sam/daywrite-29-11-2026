import { useCallback, useState } from "react";
import { AppState, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { authService } from "../services/auth";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { readReflectionAllowance } from "./service";
import { JListText, useJournalColors } from "./ui";

type Usage = Awaited<ReturnType<typeof readReflectionAllowance>>;

export function ReflectionUsage({ owner }: { owner: string }) {
  const c = useJournalColors();
  const entitlement = useDaywriteStore((s) => s.entitlement.pro);
  const [state, setState] = useState<Usage | "loading" | "guest" | "offline">("loading");
  useFocusEffect(useCallback(() => {
    let revision = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const request = ++revision;
      clearTimeout(timer);
      try {
        const session = await authService.getSession();
        if (request !== revision) return;
        if (!session || session.user.id !== owner) {
          setState("guest");
          return;
        }
        const allowance = await readReflectionAllowance(owner);
        if (request !== revision) return;
        setState(allowance);
        timer = setTimeout(() => { void refresh(); }, Math.max(1000, Date.parse(allowance.resets_at) - Date.now() + 1000));
      } catch {
        if (request === revision) setState("offline");
      }
    }
    void refresh();
    const listener = AppState.addEventListener("change", (value) => {
      if (value === "active") void refresh();
    });
    return () => { revision++; clearTimeout(timer); listener.remove(); };
  }, [owner, entitlement]));

  const usage = typeof state === "object" ? state : null;
  const limit = usage?.paid ? 5 : 3;
  const used = usage ? Math.max(0, limit - usage.remaining) : 0;
  return (
    <View style={{ padding: 16, gap: 8, borderRadius: 18, backgroundColor: c.soft }}>
      <JListText style={{ fontFamily: "Nunito_700Bold" }}>Reflections on your moments</JListText>
      <JListText style={{ fontSize: 13, color: c.muted }}>
        Choose Reflect with AI for a fresh perspective on a single journal entry.
      </JListText>
      {usage ? <>
        <JListText>{usage.paid ? "Pro" : "Free"} · {used} of {limit} used {usage.paid ? "today" : "this week"}</JListText>
        <View accessibilityRole="progressbar" accessibilityLabel="AI reflections used"
          accessibilityValue={{ min: 0, max: limit, now: used, text: `${used} used, ${usage.remaining} remaining` }}
          style={{ height: 7, borderRadius: 4, overflow: "hidden", backgroundColor: c.line }}>
          <View style={{ width: `${used / limit * 100}%`, height: "100%", backgroundColor: c.lavender }} />
        </View>
        <JListText style={{ fontSize: 12, color: c.muted }}>
          {usage.remaining} left · Renews {new Date(usage.resets_at).toLocaleString(undefined, {weekday:"short", hour:"numeric", minute:"2-digit"})} (device time).
        </JListText>
      </> : <JListText style={{ fontSize: 13, color: c.muted }}>
        {state === "guest" ? "Sign in for 3 reflections each week." : state === "offline" ? "Usage is unavailable right now." : "Checking your allowance…"}
      </JListText>}
      <JListText style={{ fontSize: 12, color: c.muted }}>Private saves are unlimited. Recaps have their own allowance.</JListText>
    </View>
  );
}
