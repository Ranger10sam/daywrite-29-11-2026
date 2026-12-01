import { useEffect, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import { JListText, useJournalColors, useJournalMotion } from "./ui";
import { AppIcon } from "./AppIcon";

export function VoiceButton({
  listening,
  grace,
  disabled,
  onPress,
}: {
  listening: boolean;
  grace?: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useJournalColors();
  const motion = useJournalMotion();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!listening || !motion) {
      pulse.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.12,
          duration: 700,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [listening, motion, pulse]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        listening ? "Finish speaking" : "Speak your reflection"
      }
      accessibilityState={{ disabled, selected: listening }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        padding: 14,
        borderRadius: 22,
        backgroundColor: listening ? (c.dark ? "#234237" : "#E0F2E7") : c.soft,
        borderWidth: 1,
        borderColor: listening ? "#5EAE82" : c.line,
      }}
    >
      {({ pressed }) => (
        <>
          <Animated.View
            style={{
              transform: [{ scale: pulse }],
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: listening ? "#397D59" : c.surface,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AppIcon
              name="mic"
              size={24}
              color={listening ? "#FFFFFF" : c.ink}
              active={pressed}
            />
          </Animated.View>
          <View style={{ flex: 1 }}>
            <JListText style={{ fontFamily: "Nunito_700Bold" }}>
              {listening
                ? "Listening · tap to finish"
                : "Speak your reflection"}
            </JListText>
            <JListText
              accessibilityLiveRegion="polite"
              style={{ fontSize: 12, color: c.muted }}
            >
              {listening
                ? grace
                  ? `Finishing in ${grace}…`
                  : "Your words appear as you speak"
                : "Tap the microphone to begin"}
            </JListText>
          </View>
        </>
      )}
    </Pressable>
  );
}
