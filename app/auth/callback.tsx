import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { authService } from "../../src/services/auth";
import { Button, ErrorText, Label, Screen } from "../../src/components/ui";
export default function Callback() {
  const [error, setError] = useState("");
  const params = useLocalSearchParams<{
    error?: string;
    error_description?: string;
  }>();
  const linkError = params.error_description || params.error;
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
  const failure =
    error || (linkError ? `Sign-in did not finish: ${linkError}` : "");
  return (
    <Screen
      title={failure ? "Sign-in did not finish" : "Welcome back"}
      subtitle={
        failure
          ? "Nothing changed. You can try again from account settings."
          : "Your account link is being processed securely."
      }
    >
      <ErrorText message={failure} />
      {!failure && (
        <Label>
          If you opened a password reset email, choose a new password after
          verification finishes.
        </Label>
      )}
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
