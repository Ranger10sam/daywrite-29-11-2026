import { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { Redirect } from "expo-router";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
import { authService } from "../src/services/auth";
import { isLocalOnlyDevelopment } from "../src/config/development";
export default function Index() {
  const onboarded = useDaywriteStore((s) => s.data.preferences.onboarded);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void authService
      .getSession()
      .then((s) => {
        if (live) setSignedIn(!!s);
      })
      .catch(() => {
        if (live) setSignedIn(false);
      });
    return () => {
      live = false;
    };
  }, []);
  if (isLocalOnlyDevelopment())
    return <Redirect href={onboarded ? "/(tabs)" : "/onboarding"} />;
  if (signedIn === null)
    return <ActivityIndicator accessibilityLabel="Opening Daywrite" />;
  return (
    <Redirect
      href={!signedIn ? "/auth" : onboarded ? "/(tabs)" : "/onboarding"}
    />
  );
}
