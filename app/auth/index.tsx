import { useState } from "react";
import { router } from "expo-router";
import {
  Button,
  Card,
  Chip,
  ErrorText,
  Field,
  Label,
  Screen,
  styles,
  useTask,
} from "../../src/components/ui";
import { View } from "react-native";
import { authService } from "../../src/services/auth";
import { signInWithGoogle } from "../../src/services/auth/google";

export default function Auth() {
  const [mode, setMode] = useState<"login" | "signup" | "reset" | "password">(
    "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const task = useTask();
  const submit = () =>
    task.run(async () => {
      if (mode === "reset") {
        await authService.resetPassword(email);
        setMessage(
          "If this email is registered, a reset link is on its way. Open the newest link on this device.",
        );
      } else if (mode === "password") {
        await authService.updatePassword(password);
        setMessage("Your password has been updated.");
      } else if (mode === "signup") {
        const result = await authService.signUp(email, password);
        if (result.verificationRequired)
          setMessage(
            "Check your email to verify your account. Open the link on this device.",
          );
        else router.replace("/");
      } else {
        await authService.signIn(email, password);
        router.replace("/");
      }
    });
  return (
    <Screen
      back
      title="A home for your progress"
      subtitle="An account lets you sync securely across devices."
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
      <View style={[styles.wrap, { marginVertical: 14 }]}>
        {(
          [
            ["login", "Sign in"],
            ["signup", "Create account"],
            ["reset", "Reset password"],
            ["password", "New password"],
          ] as const
        ).map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            selected={mode === key}
            onPress={() => {
              setMode(key);
              setMessage("");
              task.setError("");
            }}
          />
        ))}
      </View>
      {mode !== "password" && (
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
      )}
      {mode !== "reset" && (
        <Field
          label={
            mode === "login"
              ? "Password"
              : "New password (at least 8 characters)"
          }
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
        />
      )}
      <ErrorText message={task.error} />
      {message && (
        <Card>
          <Label>{message}</Label>
        </Card>
      )}
      <Button
        label={
          mode === "login"
            ? "Sign in"
            : mode === "signup"
              ? "Create account"
              : mode === "reset"
                ? "Send reset link"
                : "Update password"
        }
        disabled={
          !authService.isConfigured() ||
          (mode !== "password" && !email.includes("@")) ||
          (mode !== "reset" && password.length < (mode === "login" ? 1 : 8))
        }
        loading={task.busy}
        onPress={submit}
      />
      {(mode === "login" || mode === "signup") &&
        authService.isGoogleEnabled() && (
          <>
            <Label
              muted
              style={{ textAlign: "center", fontSize: 13, marginVertical: 10 }}
            >
              or
            </Label>
            <Button
              label="Continue with Google"
              variant="secondary"
              loading={task.busy}
              onPress={() =>
                task.run(async () => {
                  if (await signInWithGoogle()) router.replace("/");
                })
              }
            />
          </>
        )}
      {!authService.isConfigured() && (
        <Label muted style={{ fontSize: 13, marginTop: 14 }}>
          Cloud accounts are waiting for the owner’s Supabase configuration.
          Device-only journeys work now.
        </Label>
      )}
    </Screen>
  );
}
