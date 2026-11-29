import { router } from "expo-router";
import { Button, Label, Screen } from "../../src/components/ui";
export default function Callback() {
  return (
    <Screen
      title="Welcome back"
      subtitle="Your account link is being processed securely."
    >
      <Label>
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
