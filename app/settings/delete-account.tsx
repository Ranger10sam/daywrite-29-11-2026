import { useState } from "react";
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
import { authService } from "../../src/services/auth";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { deleteData } from "../../src/services/storage/persistence";

export default function DeleteAccount() {
  const store = useDaywriteStore();
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const task = useTask();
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
      <Field
        label="Current account password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />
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
        disabled={confirmation !== "DELETE" || password.length === 0}
        loading={task.busy}
        onPress={() =>
          task.run(async () => {
            const owner = store.data.ownerId;
            if (useDaywriteStore.getState().data.ownerId !== owner)
              throw new Error(
                "Your account changed. Review deletion from the current account.",
              );
            const session = await authService.getSession();
            if (!session?.user.email || session.user.id !== owner)
              throw new Error("Sign in to the account you want to delete.");
            await authService.signIn(session.user.email, password);
            if (useDaywriteStore.getState().data.ownerId !== owner)
              throw new Error(
                "Your account changed. Review deletion from the current account.",
              );
            await authService.deleteAccount(owner);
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
