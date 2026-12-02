import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { router } from "expo-router";
import { authService } from "../../src/services/auth";
import { useToast } from "../../src/components/Toast";
import { isLocalOnlyDevelopment } from "../../src/config/development";
import {
  JournalScreen,
  JListText,
  JAction,
  useJournalColors,
  journalStyles as s,
} from "../../src/journal/ui";
export default function Auth() {
  const c = useJournalColors(),
    toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <JournalScreen>
      <View style={{ gap: 22, paddingVertical: 40 }}>
        <Image
          source={require("../../assets/brand/icon.png")}
          style={{ width: 80, height: 80, borderRadius: 24 }}
        />
        <JListText
          style={{
            fontFamily: "Nunito_800ExtraBold",
            fontSize: 32,
            lineHeight: 40,
          }}
        >
          Welcome to Daywrite.
        </JListText>
        <JListText style={s.heading}>Your story deserves space.</JListText>
        <JListText style={{ color: c.muted }}>
          Small joys, tangled thoughts, ordinary days. Bring them all. Start
          your private journal and discover gentle insights with free AI
          reflections.
        </JListText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          disabled={busy}
          onPress={() => {
            if (!authService.isConfigured()) {
              toast(
                "Google sign-in is not configured in this environment.",
                "error",
              );
              return;
            }
            setBusy(true);
            void authService
              .signInWithGoogle()
              .then((ok) => {
                if (ok) router.replace("/");
              })
              .catch((error) =>
                toast(
                  error instanceof Error
                    ? error.message
                    : "Sign-in could not finish.",
                  "error",
                ),
              )
              .finally(() => setBusy(false));
          }}
          style={{
            padding: 17,
            borderRadius: 24,
            borderWidth: 0.5,
            borderColor: c.line,
            backgroundColor: c.surface,
            flexDirection: "row",
            gap: 14,
            alignItems: "center",
            justifyContent: "center",
            opacity: busy ? 0.6 : 1,
          }}
        >
          <FontAwesome name="google" size={22} color="#4285F4" />
          <JListText style={{ fontFamily: "Nunito_700Bold" }}>
            {busy ? "Opening Google…" : "Continue with Google"}
          </JListText>
        </Pressable>
        <JListText style={{ fontSize: 12, color: c.muted }}>
          Your account has its own journal on this device. Pages are not
          uploaded or moved from a guest journal when you sign in.
        </JListText>
        {isLocalOnlyDevelopment() && (
          <JAction
            label="Continue in local development"
            secondary
            onPress={() => router.replace("/")}
          />
        )}
      </View>
    </JournalScreen>
  );
}
