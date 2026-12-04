import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { authService } from "../services/auth";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { JListText, useJournalColors } from "./ui";
import { StaticAppIcon } from "./StaticAppIcon";

// Session-aware invitation only; guest journals are not migrated or uploaded by sign-in.
export function SignInBanner() {
  const c = useJournalColors();
  const owner = useDaywriteStore((s) => s.data.ownerId);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    let revision = 0;
    const current = revision;
    void authService
      .getSession()
      .then((session) => {
        if (live && current === revision) setSignedIn(!!session);
      })
      .catch(() => {
        if (live && current === revision) setSignedIn(false);
      });
    const stop = authService.subscribe((_event, session) => {
      revision++;
      if (live) setSignedIn(!!session);
    });
    return () => {
      live = false;
      stop();
    };
  }, [owner]);
  if (signedIn !== false) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Sign in with Google for 3 free AI moment reflections per week"
      onPress={() => router.push("/auth")}
      android_ripple={{ color: "#858BB025" }}
      style={{
        backgroundColor: c.soft,
        padding: 15,
        borderRadius: 18,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <StaticAppIcon name="account" color={c.lavender} size={23} />
      <View style={{ flex: 1, gap: 3 }}>
        <JListText
          style={{ fontFamily: "Nunito_700Bold", fontSize: 14, lineHeight: 20 }}
        >
          A little more insight, for free.
        </JListText>
        <JListText style={{ color: c.muted, fontSize: 12, lineHeight: 18 }}>
          Sign in with Google for 3 free AI moment reflections per week and backup for your mood
          logs and habits.
        </JListText>
      </View>
      <StaticAppIcon name="next" color={c.lavender} size={18} />
    </Pressable>
  );
}
