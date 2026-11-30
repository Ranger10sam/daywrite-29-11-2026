import { useState } from "react";
import { Platform, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import {
  getConflictPreview,
  resolveSyncConflict,
} from "../../src/services/storage/sync";
import {
  encryptBackup,
  decryptBackup,
} from "../../src/services/backup/encrypted";
import { syncNow } from "../../src/hooks/useServices";
import {
  Button,
  Card,
  Chip,
  ErrorText,
  Field,
  Label,
  Screen,
  Section,
  styles,
  useTask,
} from "../../src/components/ui";
import { PreferenceToggle } from "../../src/components/PreferenceToggle";

export default function DataSettings() {
  const store = useDaywriteStore();
  const task = useTask();
  const [password, setPassword] = useState("");
  const [encrypted, setEncrypted] = useState(true);
  const [importText, setImportText] = useState("");
  const [prepared, setPrepared] = useState("");
  const [preview, setPreview] = useState<ReturnType<
    typeof store.previewImport
  > | null>(null);
  const [message, setMessage] = useState("");
  const exportFile = () =>
    task.run(async () => {
      const content = encrypted
        ? await encryptBackup(store.exportBackup(), password)
        : store.exportBackup();
      const filename = encrypted
        ? "daywrite-encrypted.daywrite"
        : "daywrite-backup.json";
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(
          new Blob([content], { type: "application/json" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const { File, Paths } = await import("expo-file-system");
        const Sharing = await import("expo-sharing");
        const file = new File(Paths.cache, filename);
        file.write(content);
        await Sharing.shareAsync(file.uri, {
          mimeType: "application/json",
          dialogTitle: "Save your Daywrite backup",
        });
      }
      setMessage(
        "Backup created. Keep it somewhere private and save its password separately.",
      );
    });
  const choose = () =>
    task.run(async () => {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/json",
          "text/plain",
          "application/octet-stream",
          "*/*",
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const selected = result.assets[0];
      if (!selected) throw new Error("No file was selected.");
      if (selected.size && selected.size > 25_000_000)
        throw new Error("Choose a backup under 25 MB.");
      const text =
        Platform.OS === "web"
          ? await (await fetch(selected.uri)).text()
          : await new (await import("expo-file-system")).File(
              selected.uri,
            ).text();
      setImportText(text);
      setPreview(null);
      setPrepared("");
    });
  const prepare = () =>
    task.run(async () => {
      let text = importText;
      try {
        if (
          (JSON.parse(text) as { format?: string }).format ===
          "daywrite.encrypted"
        )
          text = await decryptBackup(text, password);
      } catch (e) {
        throw new Error(
          e instanceof Error ? e.message : "This backup could not be opened.",
        );
      }
      const result = store.previewImport(text);
      setPrepared(text);
      setPreview(result);
    });
  return (
    <Screen
      back
      title="Your progress belongs to you"
      subtitle="Portable backups and transparent synchronization."
    >
      <Card>
        <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
          Saved on your device first
        </Label>
        <Label muted>{store.syncStatus}</Label>
        <Label muted style={{ fontSize: 12 }}>
          {store.data.outbox.filter((o) => o.status === "pending").length}{" "}
          pending changes ·{" "}
          {store.data.outbox.filter((o) => o.status === "conflict").length}{" "}
          conflicts
        </Label>
        <Button
          label="Sync now"
          variant="secondary"
          loading={task.busy}
          onPress={() =>
            task.run(async () => {
              await syncNow();
              setMessage(
                useDaywriteStore.getState().syncStatus === "Synced"
                  ? "Cloud sync complete."
                  : "Check your account connection and sync status. Device-only spaces stay local.",
              );
            })
          }
        />
      </Card>
      <Section title="Make a portable backup" />
      <Card>
        <PreferenceToggle
          label="Password-protect backup"
          detail="AES-256-GCM with PBKDF2-SHA256. Passwords cannot be recovered."
          value={encrypted}
          onChange={setEncrypted}
        />
        <Field
          label="Backup password (10+ characters)"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          autoComplete="off"
        />
        <Label muted style={{ fontSize: 12 }}>
          Backups contain journeys, schedules, history, notes and preferences.
          Credentials, purchase entitlements and analytics consent are excluded.
        </Label>
        <Button
          label={
            encrypted ? "Export encrypted backup" : "Export plain JSON backup"
          }
          icon="download-outline"
          disabled={encrypted && password.length < 10}
          loading={task.busy}
          onPress={exportFile}
        />
      </Card>
      <Section title="Restore your progress" />
      <Button
        label="Choose a backup file"
        icon="document-outline"
        variant="secondary"
        onPress={choose}
      />
      <Field
        label="Or paste a Daywrite backup"
        value={importText}
        onChangeText={(s) => {
          setImportText(s);
          setPreview(null);
          setPrepared("");
        }}
        multiline
        numberOfLines={5}
        placeholder="Versioned JSON or encrypted Daywrite backup"
        style={{ maxHeight: 180 }}
      />
      <Button
        label="Validate and preview import"
        disabled={!importText.trim()}
        loading={task.busy}
        onPress={prepare}
      />
      {preview && (
        <Card style={{ marginTop: 14 }}>
          <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
            Review this import
          </Label>
          <View style={styles.wrap}>
            <Chip label={`${preview.journeys} journeys`} />
            <Chip label={`${preview.missions} missions`} />
            <Chip label={`${preview.progressEntries} progress entries`} />
            <Chip label={`${preview.notes} notes`} />
            <Chip label={`${preview.roadmapGoals} roadmap goals`} />
            <Chip label={`${preview.activities} activities`} />
            <Chip label={`${preview.habits} habits`} />
            <Chip label={`${preview.checkIns} private check-ins`} />
          </View>
          <Label muted style={{ fontSize: 13 }}>
            Records with IDs already on this device stay unchanged. New progress
            entries are deduplicated. Paid access and analytics consent are
            never imported.
          </Label>
          <Button
            label="Import these records"
            loading={task.busy}
            onPress={() =>
              task.run(async () => {
                await store.importBackup(prepared);
                setPreview(null);
                setImportText("");
                setPrepared("");
                setMessage(
                  "Your backup is imported. Existing records and all recorded work are kept.",
                );
              })
            }
          />
        </Card>
      )}
      {store.data.outbox.some((o) => o.status === "conflict") && (
        <>
          <Section title="Changes that need your choice" />
          {store.data.outbox
            .filter((o) => o.status === "conflict")
            .filter(
              (o, index, rows) =>
                rows.findIndex(
                  (r) => r.entity === o.entity && r.entityId === o.entityId,
                ) === index,
            )
            .map((op) => (
              <Card key={op.id} style={{ marginBottom: 12 }}>
                <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
                  {op.entity.replaceAll("_", " ")}
                </Label>
                <Label muted>{op.error}</Label>
                <Label style={{ fontFamily: "Nunito_700Bold" }}>
                  On this device
                </Label>
                <Label selectable style={{ fontSize: 11 }}>
                  {JSON.stringify(
                    getConflictPreview(store.data, op.id).local,
                    null,
                    2,
                  )}
                </Label>
                <Label style={{ fontFamily: "Nunito_700Bold" }}>
                  From the server
                </Label>
                <Label selectable style={{ fontSize: 11 }}>
                  {JSON.stringify(
                    getConflictPreview(store.data, op.id).server ??
                      "Removed on server",
                    null,
                    2,
                  )}
                </Label>
                <Button
                  label="Keep server version"
                  variant="secondary"
                  onPress={() =>
                    task.run(() =>
                      store.replaceSyncedData(
                        resolveSyncConflict(store.data, op.id, "server"),
                        "Saved on device",
                        store.data.updatedAt,
                      ),
                    )
                  }
                />
                {!["progress_entries", "plan_revisions"].includes(
                  op.entity,
                ) && (
                  <Button
                    label="Use my device version"
                    variant="ghost"
                    onPress={() =>
                      task.run(() =>
                        store.replaceSyncedData(
                          resolveSyncConflict(store.data, op.id, "local"),
                          "Saved on device",
                          store.data.updatedAt,
                        ),
                      )
                    }
                  />
                )}
              </Card>
            ))}
        </>
      )}
      {message && (
        <Card style={{ marginTop: 14 }}>
          <Label>{message}</Label>
        </Card>
      )}
      <ErrorText message={task.error} />
    </Screen>
  );
}
