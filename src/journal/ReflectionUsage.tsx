import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { useIsFocused } from "expo-router";
import { authService } from "../services/auth";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { readAIUsage } from "./service";
import { JAction, JListText, useJournalColors } from "./ui";

type Usage = Awaited<ReturnType<typeof readAIUsage>>;
export function ReflectionUsage({ owner }: { owner: string }) {
  const c = useJournalColors();
  const focused = useIsFocused();
  const entitlement = useDaywriteStore((s) => s.entitlement.pro);
  const [state, setState] = useState<Usage | "loading" | "guest" | "offline">(
    "loading",
  );
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!focused) return;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      const request = ++revision;
      clearTimeout(timer);
      setState("loading");
      try {
        const session = await authService.getSession();
        if (request !== revision) return;
        if (!session || session.user.id !== owner) {
          setState("guest");
          return;
        }
        const usage = await readAIUsage(owner);
        if (request !== revision) return;
        setState(usage);
        const nextReset = Math.min(
          ...usage.allowances
            .filter((a) => a.feature === "moment")
            .map((a) => Date.parse(a.resets_at)),
        );
        timer = setTimeout(
          () => {
            void refresh();
          },
          Math.max(1000, nextReset - Date.now() + 1000),
        );
      } catch {
        if (request === revision) setState("offline");
      }
    }
    void refresh();
    const listener = AppState.addEventListener("change", (value) => {
      if (value === "active") void refresh();
    });
    return () => {
      revision++;
      clearTimeout(timer);
      listener.remove();
    };
  }, [owner, entitlement, retry, focused]);

  if (typeof state === "string")
    return (
      <>
        <JListText
          accessibilityRole={state === "offline" ? "alert" : undefined}
        >
          {state === "guest"
            ? "Sign in to see your AI allowance."
            : state === "offline"
              ? "AI usage could not be loaded. Reconnect and try again."
              : "Checking your AI usage…"}
        </JListText>
        {state === "offline" && (
          <JAction
            label="Try again"
            onPress={() => setRetry((value) => value + 1)}
          />
        )}
      </>
    );
  const usage = state.allowances.find((item) => item.feature === "moment")!;
  return (
    <>
      <JListText>
        Your {usage.paid ? "Pro" : "Free"} plan · live account usage
      </JListText>
      <JListText style={{ color: c.muted }}>
        These are AI request allowances, not token balances. Private saves do
        not use AI credits. Extra account credits are included in your total and
        expire at the next renewal.
      </JListText>
      <View
        style={{
          padding: 18,
          gap: 10,
          borderRadius: 18,
          backgroundColor: c.soft,
        }}
      >
        <JListText style={{ fontFamily: "Nunito_700Bold" }}>
          Moment reflections
        </JListText>
        <JListText>
          {!usage.enabled
            ? `${usage.used} used · not included in your current plan`
            : usage.limit_count === null
              ? `${usage.used} used · no personal request cap`
              : `${usage.used} of ${usage.limit_count} used · ${usage.remaining} left`}
        </JListText>
        {usage.enabled && usage.limit_count !== null && (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Moment reflections used"
            accessibilityValue={{
              min: 0,
              max: usage.limit_count,
              now: Math.min(usage.used, usage.limit_count),
              text: `${usage.used} used, ${usage.remaining} remaining`,
            }}
            style={{
              height: 7,
              borderRadius: 4,
              overflow: "hidden",
              backgroundColor: c.line,
            }}
          >
            <View
              style={{
                width: `${Math.min(1, usage.used / usage.limit_count) * 100}%`,
                height: "100%",
                backgroundColor: c.lavender,
              }}
            />
          </View>
        )}
        {usage.enabled && (
          <JListText style={{ fontSize: 12, color: c.muted }}>
            {usage.period === "day" ? "Daily" : "Weekly"} window · Renews{" "}
            {new Date(usage.resets_at).toLocaleString()} (device time).
          </JListText>
        )}
      </View>
      <JAction
        label="Refresh usage"
        secondary
        onPress={() => setRetry((value) => value + 1)}
      />
      <JListText style={{ color: c.muted, fontSize: 12 }}>
        Moment reflections and AI habit enhancements share an allowance. Daily
        and weekly recaps are separate from this allowance. Failed requests
        return your personal allowance. All AI features remain subject to the
        shared service capacity.
      </JListText>
    </>
  );
}
