import { router } from "expo-router";
import {
  Button,
  Card,
  ErrorText,
  Label,
  Screen,
  useTask,
} from "../../src/components/ui";
import { authService } from "../../src/services/auth";

export default function Auth() {
  const task = useTask();
  return (
    <Screen
      back
      title="A home for your progress"
      subtitle="Continue with Google to create your account or sign in."
    >
      <Card>
        <Label style={{ fontFamily: "Nunito_700Bold" }}>
          Your local and cloud spaces
        </Label>
        <Label muted style={{ fontSize: 13 }}>
          Each account has its own data. Export your device-only journeys before
          signing in, then import them into your account if you want to sync
          them.
        </Label>
      </Card>
      <ErrorText message={task.error} />
      <Button
        label="Continue with Google"
        disabled={!authService.isConfigured()}
        loading={task.busy}
        onPress={() =>
          task.run(async () => {
            if (await authService.signInWithGoogle()) router.replace("/");
          })
        }
      />
      <Label muted style={{ fontSize: 13, marginTop: 14 }}>
        Google manages your sign-in. Daywrite never asks for your Google
        password.
      </Label>
      {!authService.isConfigured() && (
        <Label muted style={{ fontSize: 13, marginTop: 14 }}>
          Cloud accounts are waiting for the owner's Supabase configuration.
          Device-only journeys work now.
        </Label>
      )}
    </Screen>
  );
}
