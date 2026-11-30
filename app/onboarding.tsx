import { useState } from "react";
import { router } from "expo-router";
import {
  Button,
  Card,
  ErrorText,
  Field,
  Label,
  Screen,
  Title,
} from "../src/components/ui";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
export default function Welcome() {
  const { updatePreferences } = useDaywriteStore();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Screen
      title="A little closer, every day."
      subtitle="Tell Daywrite where you want to go. Build a realistic path, then record life as it happens."
    >
      <Card>
        <Title small>Your goals, your pace.</Title>
        <Label>
          No timer or perfect streak required. Describe an ambition, review the
          roadmap, and adapt it as you learn.
        </Label>
        <Label>
          Mood and energy check-ins are optional. You choose what to share.
        </Label>
      </Card>
      <Field
        label="What should we call you? (optional)"
        value={name}
        onChangeText={setName}
      />
      <ErrorText message={error} />
      <Button
        label="Start my next chapter"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await updatePreferences({
              displayName: name.trim().slice(0, 80),
              onboarded: true,
            });
            router.replace("/(tabs)");
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Could not save your preferences.",
            );
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
