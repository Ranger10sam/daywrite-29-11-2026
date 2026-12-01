import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, TextInput, View, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useReducedMotion } from "react-native-reanimated";
import { Button, Label, Icon } from "./ui";
import { useTheme } from "../theme/useTheme";
import { startVoice, stopVoice, cancelVoice } from "../services/voice";
export function ThinkingGlow({ active }: { active: boolean }) {
  const [phase] = useState(() => new Animated.Value(0.25));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!active || reduced) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, {
          toValue: 0.85,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(phase, {
          toValue: 0.25,
          duration: 1500,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [active, phase, reduced]);
  if (!active) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: reduced ? 0.5 : phase }]}
    >
      <LinearGradient
        colors={["#86B9BF", "#B6A2E9", "#D7C69D"]}
        style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 5 }}
      />
      <LinearGradient
        colors={["#D7C69D", "#B6A2E9", "#86B9BF"]}
        style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: 5 }}
      />
      <LinearGradient
        colors={["#86B9BF", "#B6A2E9", "#D7C69D"]}
        style={{ height: 4 }}
      />
      <LinearGradient
        colors={["#D7C69D", "#B6A2E9", "#86B9BF"]}
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 4,
        }}
      />
    </Animated.View>
  );
}
export function ConversationCanvas({
  text,
  onChange,
  onSend,
  busy,
  question,
  onError,
}: {
  text: string;
  onChange: (text: string) => void;
  onSend: () => void;
  busy: boolean;
  question?: string;
  onError: (error: unknown) => void;
}) {
  const t = useTheme();
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [grace, setGrace] = useState<number | undefined>();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void cancelVoice();
    };
  }, []);
  const speak = async () => {
    if (listening) {
      await stopVoice();
      return;
    }
    const prefix = text;
    setListening(true);
    try {
      const result = await startVoice((update) => {
        if (!alive.current) return;
        if (update.text !== undefined)
          onChange([prefix, update.text].filter(Boolean).join(" "));
        if (update.level !== undefined) setLevel(update.level);
        setGrace(update.remaining);
      });
      if (alive.current) onChange([prefix, result].filter(Boolean).join(" "));
    } catch (e) {
      if (alive.current) onError(e);
    } finally {
      if (alive.current) {
        setListening(false);
        setLevel(0);
        setGrace(undefined);
      }
    }
  };
  return (
    <View style={{ paddingVertical: 24, gap: 20 }}>
      <Label muted style={{ letterSpacing: 3, fontSize: 11 }}>
        DAYWRITE / A LITTLE CLOSER
      </Label>
      <Label
        accessibilityRole="header"
        style={{
          fontSize: 38,
          lineHeight: 45,
          fontFamily: "Nunito_700Bold",
          letterSpacing: -1.5,
        }}
      >
        {question || "What’s on your mind?"}
      </Label>
      <Label muted>
        {question
          ? "We’ll shape the next step together."
          : "A thought. An ambition. Somewhere you’ve been. Start anywhere."}
      </Label>
      <View
        style={{
          borderWidth: 1,
          borderColor: t.border,
          borderRadius: 28,
          backgroundColor: t.surface,
          padding: 20,
        }}
      >
        <TextInput
          accessibilityLabel="Tell Daywrite what happened or what you want"
          placeholder="Today, I…"
          placeholderTextColor={t.muted}
          multiline
          value={text}
          onChangeText={onChange}
          editable={!busy && !listening}
          style={{
            color: t.text,
            fontFamily: "Nunito_400Regular",
            fontSize: 20,
            lineHeight: 29,
            minHeight: 130,
            textAlignVertical: "top",
          }}
        />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 16,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={listening ? "Finish speaking" : "Speak instead"}
            disabled={busy}
            onPress={() => {
              void speak();
            }}
            style={{
              backgroundColor: t.secondary,
              borderRadius: 30,
              padding: 16,
            }}
          >
            <Icon name={listening ? "stop" : "mic-outline"} />
          </Pressable>
          {listening ? (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              {[0.4, 0.7, 1, 0.8, 0.45].map((n, i) => (
                <View
                  key={i}
                  style={{
                    width: 4,
                    height: 8 + Math.max(0, level) * n * 24,
                    borderRadius: 4,
                    backgroundColor: t.strong,
                  }}
                />
              ))}
            </View>
          ) : (
            <Label muted>Make room for a small beginning.</Label>
          )}
        </View>
      </View>
      {listening && (
        <Label accessibilityLiveRegion="polite">
          {grace
            ? `Finishing in ${grace}…`
            : "Listening · your words appear here"}
        </Label>
      )}
      <Button
        label={busy ? "Connecting the dots…" : "Continue"}
        onPress={onSend}
        disabled={!text.trim() || listening || busy}
        loading={busy}
      />
      <Label muted style={{ fontSize: 12, lineHeight: 18 }}>
        Continue sends this message, including any feelings you choose to share,
        to AI for a review draft. Nothing is logged until you confirm. Voice
        uses your device’s speech service; audio may be processed remotely.
      </Label>
    </View>
  );
}
