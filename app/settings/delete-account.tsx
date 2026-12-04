import { draftStorage } from "../../src/services/drafts";
import { clearEntries } from "../../src/journal/repository";
import { clearHabitRecords } from "../../src/journal/habitRepository";
import { clearJournalOutboxes } from "../../src/journal/cloud";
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
  const task = useTask();
  return (
    <Screen back title="Delete your account">
      <Card>
        <Label>
          This permanently deletes your cloud account and its saved records,
          including local journal moments. Your account’s local data will also be
          removed from this device.
        </Label>
        <Label muted>
          Keep a copy of any journal moments you want to retain. Deleting an
          account does not cancel a Google Play subscription. Manage your
          subscription in Google Play.
        </Label>
      </Card>
      <Card>
        <Label>
          Deletion requires a Google sign-in from the last ten minutes. Verify
          with the same Google account, then return here and confirm deletion.
          Signing in does not delete anything.
        </Label>
        <Button
          label="Verify with Google"
          variant="secondary"
          loading={task.busy}
          onPress={() =>
            task.run(async () => {
              await authService.signInWithGoogle();
            })
          }
        />
      </Card>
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
        disabled={confirmation !== "DELETE"}
        loading={task.busy}
        onPress={() =>
          task.run(async () => {
            const owner = store.data.ownerId;
            if (useDaywriteStore.getState().data.ownerId !== owner)
              throw new Error(
                "Your account changed. Review deletion from the current account.",
              );
            const session = await authService.getSession();
            if (!session || session.user.id !== owner)
              throw new Error("Sign in to the account you want to delete.");
            if (useDaywriteStore.getState().data.ownerId !== owner)
              throw new Error(
                "Your account changed. Review deletion from the current account.",
              );
            await authService.deleteAccount(owner);
            await clearEntries(owner);
            await clearHabitRecords(owner);
            await clearJournalOutboxes(owner);
            await draftStorage.removeItem(`journal-weekly-v1:${owner}`);
            await draftStorage.removeItem(`journal-composer:${owner}`);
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
