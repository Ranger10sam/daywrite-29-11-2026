import { useEffect, useState } from "react";
import { router } from "expo-router";
import {
  Button,
  Card,
  ErrorText,
  Field,
  Label,
  Screen,
  useTask,
} from "../../src/components/ui";
import {
  authService,
  ReauthenticationRequiredError,
} from "../../src/services/auth";
import { signInWithGoogle } from "../../src/services/auth/google";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { deleteData } from "../../src/services/storage/persistence";

export default function DeleteAccount() {
  const store = useDaywriteStore();
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  // Accounts created with Google have no password; they confirm with Google instead.
  const [usesPassword, setUsesPassword] = useState(true);
  const task = useTask();
  useEffect(() => {
    void authService
      .getSession()
      .then((session) => {
        const providers = session?.user.app_metadata.providers as
          | string[]
          | undefined;
        if (providers && !providers.includes("email")) setUsesPassword(false);
      })
      .catch(() => undefined);
  }, []);
  return (
    <Screen back title="Delete your account">
      <Card>
        <Label>
          This permanently deletes your cloud account and its journeys, notes,
          progress, and other private records. Your account’s local data will
          also be removed from this device.
        </Label>
        <Label muted>
          Export a backup first if you want to keep your work. Deleting an
          account does not cancel a Google Play subscription. Manage your
          subscription in Google Play.
        </Label>
      </Card>
      {usesPassword ? (
        <Field
          label="Current account password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
      ) : (
        <Label muted>
          You signed in with Google. When you continue, choose the same Google
          account to confirm it’s you.
        </Label>
      )}
      <Field
        label="Type DELETE to confirm"
        value={confirmation}
        onChangeText={setConfirmation}
        autoCapitalize="characters"
      />
      <ErrorText message={task.error} />
      <Button
        label="Permanently delete my account"
        variant="danger"
        disabled={
          confirmation !== "DELETE" || (usesPassword && password.length === 0)
        }
        loading={task.busy}
        onPress={() =>
          task.run(async () => {
            const owner = store.data.ownerId;
            const ensureSameOwner = () => {
              if (useDaywriteStore.getState().data.ownerId !== owner)
                throw new Error(
                  "Your account changed. Review deletion from the current account.",
                );
            };
            ensureSameOwner();
            const session = await authService.getSession();
            if (!session || session.user.id !== owner)
              throw new Error("Sign in to the account you want to delete.");
            if (usesPassword) {
              if (!session.user.email)
                throw new Error("Sign in to the account you want to delete.");
              await authService.signIn(session.user.email, password);
              ensureSameOwner();
              await authService.deleteAccount(owner);
            } else {
              // A Google sign-in from the last ten minutes already satisfies
              // the server; otherwise confirm with Google, then retry once.
              try {
                await authService.deleteAccount(owner);
              } catch (error) {
                if (!(error instanceof ReauthenticationRequiredError))
                  throw error;
                if (!(await signInWithGoogle()))
                  throw new Error(
                    "Google confirmation was cancelled. Your account is unchanged.",
                  );
                ensureSameOwner();
                await authService.deleteAccount(owner);
              }
            }
            await deleteData(owner);
            // Auth's owner transition owns reminder/widget cleanup. An older
            // deletion response must never clear a newly signed-in account.
            if (!(await authService.getOfflineAccount())) router.replace("/");
          })
        }
      />
    </Screen>
  );
}
