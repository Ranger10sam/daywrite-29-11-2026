import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { authService } from "../../src/services/auth";
import { Button, Label, Screen } from "../../src/components/ui";
export default function Callback() {
  const [error, setError] = useState("");
  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined")
      void authService
        .handleCallback(window.location.href)
        .catch((e) =>
          setError(
            e instanceof Error
              ? e.message
              : "Account verification could not finish.",
          ),
        );
  }, []);
  return (
    <Screen
      title="Welcome back"
      subtitle="Your account link is being processed securely."
    >
      <Label>
        {error}
        If you opened a password reset email, choose a new password after
        verification finishes.
      </Label>
      <Button
        label="Open account settings"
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
