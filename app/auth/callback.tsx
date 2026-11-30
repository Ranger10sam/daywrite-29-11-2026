import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { authService } from "../../src/services/auth";
import { Button, Label, Screen } from "../../src/components/ui";
export default function Callback() {
  const [error, setError] = useState("");
  const { code, error: providerError } = useLocalSearchParams<{
    code?: string;
    error?: string;
  }>();
  useEffect(() => {
    let active = true;
    const finish = async () => {
      const url = new URL(
        process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL || "daywrite://auth/callback",
      );
      if (code) url.searchParams.set("code", code);
      if (providerError) url.searchParams.set("error", providerError);
      const callback =
        Platform.OS === "web" ? window.location.href : url.toString();
      if ((await authService.handleCallback(callback)) && active)
        router.replace("/");
    };
    if (code || providerError)
      void finish().catch(() => {
        if (active)
          setError(
            "Google sign-in could not finish. Return to sign-in and try again.",
          );
      });
    return () => {
      active = false;
    };
  }, [code, providerError]);
  return (
    <Screen
      title="Welcome back"
      subtitle="Your Google sign-in is being processed securely."
    >
      <Label>{error || "Returning to your progress…"}</Label>
      <Button
        label="Return to sign-in"
        onPress={() => router.replace("/auth")}
      />
      <Button
        label="Continue to Daywrite"
        variant="secondary"
        onPress={() => router.replace("/")}
      />
    </Screen>
  );
}
