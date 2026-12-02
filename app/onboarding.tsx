import { saveJournalProfile } from "../src/journal/cloud";
import { FeedbackToast } from "../src/journal/FeedbackToast";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { router } from "expo-router";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
import {
  JournalScreen,
  JListText,
  JAction,
  MoodFace,
  useJournalColors,
  journalStyles as s,
} from "../src/journal/ui";
export default function Welcome() {
  const c = useJournalColors();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <JournalScreen>
      <View style={{ alignItems: "flex-start", marginVertical: 25, gap: 24 }}>
        <MoodFace mood="calm" size={145} />
        <JListText
          style={{
            fontSize: 39,
            lineHeight: 47,
            fontFamily: "Nunito_800ExtraBold",
            letterSpacing: -1.2,
          }}
        >
          Feel it. Name it.{`\n`}Give it room.
        </JListText>
        <JListText style={{ color: c.muted }}>
          A quiet journal for your emotions, the moments that shape your day,
          and the little things you learn along the way.
        </JListText>
      </View>
      <JListText>What should we call you?</JListText>
      <TextInput
        accessibilityLabel="Your name (optional)"
        placeholder="Your first name, if you like"
        placeholderTextColor={c.muted}
        value={name}
        onChangeText={setName}
        maxLength={80}
        style={[
          s.input,
          {
            color: c.ink,
            borderBottomWidth: 1,
            borderBottomColor: c.line,
            paddingBottom: 12,
          },
        ]}
      />
      <JAction
        label={busy ? "Opening your journal�" : "Begin your journal"}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          void useDaywriteStore
            .getState()
            .updatePreferences({ displayName: name.trim(), onboarded: true })
            .then(async () => {
              const { ownerId, preferences } = useDaywriteStore.getState().data;
              await saveJournalProfile(ownerId, {
                display_name: preferences.displayName,
                timezone: preferences.timezone,
                onboarded: true,
              });
              router.replace("/(tabs)");
            })
            .catch(() =>
              setError("Could not finish setting up your journal. Try again."),
            )
            .finally(() => setBusy(false));
        }}
      />
      <JListText style={{ color: c.muted, fontSize: 12 }}>
        No streak to protect. No perfect way to feel.
      </JListText>
      <FeedbackToast message={error} />
    </JournalScreen>
  );
}
