import { PropsWithChildren } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Image,
  StyleSheet,
  TextProps,
  useColorScheme,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { moods, type Entry } from "./model";
export function useJournalColors() {
  const mode = useDaywriteStore((s) => s.data.preferences.appearance);
  const system = useColorScheme();
  const dark = mode === "dark" || (mode !== "light" && system === "dark");
  return dark
    ? {
        bg: "#24242D",
        surface: "#30303B",
        ink: "#F6F1E8",
        muted: "#C1BAC9",
        line: "#484550",
        lavender: "#7E83AA",
        soft: "#404356",
        orange: "#F28B55",
      }
    : {
        bg: "#F8F6F0",
        surface: "#FFFFFF",
        ink: "#292B38",
        muted: "#777782",
        line: "#E8E4DD",
        lavender: "#858BB0",
        soft: "#E9E7F3",
        orange: "#EB8650",
      };
}
export function JListText({ style, ...props }: TextProps) {
  const c = useJournalColors();
  return (
    <Text
      {...props}
      style={[
        {
          fontFamily: "Nunito_500Medium",
          fontSize: 15,
          lineHeight: 23,
          color: c.ink,
          textAlign: "left",
        },
        style,
      ]}
    />
  );
}
export function JournalScreen({
  children,
  title,
  back,
  onBack,
}: PropsWithChildren<{ title?: string; back?: boolean; onBack?: () => void }>) {
  const c = useJournalColors();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 24,
          paddingBottom: 125,
          gap: 22,
          flexGrow: 1,
          width: "100%",
          maxWidth: 640,
          alignSelf: "center",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
          {back && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={
                onBack ||
                (() =>
                  router.canGoBack()
                    ? router.back()
                    : router.replace("/(tabs)"))
              }
              style={{ padding: 10, marginLeft: -10 }}
            >
              <Ionicons name="chevron-back" size={23} color={c.ink} />
            </Pressable>
          )}
          <Image
            source={require("../../assets/brand/icon.png")}
            style={{ width: 29, height: 29, borderRadius: 10 }}
          />
          <JListText
            style={{
              fontFamily: "Nunito_800ExtraBold",
              fontSize: 18,
              letterSpacing: -0.5,
            }}
          >
            Daywrite
          </JListText>
          <JListText
            style={{ marginLeft: "auto", fontSize: 11, color: c.muted }}
          >
            A LITTLE SPACE FOR YOU
          </JListText>
        </View>
        {!!title && (
          <JListText
            accessibilityRole="header"
            style={{
              fontSize: 31,
              lineHeight: 39,
              fontFamily: "Nunito_800ExtraBold",
              letterSpacing: -1,
            }}
          >
            {title}
          </JListText>
        )}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
export function JAction({
  label,
  onPress,
  secondary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const c = useJournalColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        borderRadius: 24,
        padding: 13,
        backgroundColor: secondary ? c.soft : c.orange,
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <JListText
        style={{
          color: secondary ? c.ink : "#271E19",
          fontFamily: "Nunito_700Bold",
          textAlign: "center",
        }}
      >
        {label}
      </JListText>
    </Pressable>
  );
}
const faceColors = {
  joyful: "#F3CD79",
  calm: "#E7B9CF",
  neutral: "#ECE7DC",
  tense: "#EE9663",
  low: "#858BAE",
};
export function MoodFace({
  mood,
  size = 48,
}: {
  mood: (typeof moods)[number];
  size?: number;
}) {
  const happy = mood === "joyful" || mood === "calm";
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx="32" cy="32" r="30" fill={faceColors[mood]} />
      <Path
        d="M20 25 L23 25 M41 25 L44 25"
        stroke="#353544"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <Path
        d={
          happy
            ? "M23 36 Q32 47 41 36"
            : mood === "low"
              ? "M24 43 Q32 34 40 43"
              : mood === "tense"
                ? "M24 39 L29 36 L34 40 L40 37"
                : "M25 39 L39 39"
        }
        stroke="#353544"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
    </Svg>
  );
}
export function MoodPicker({
  value,
  onChange,
}: {
  value: Entry["mood"];
  onChange: (mood: Entry["mood"]) => void;
}) {
  const c = useJournalColors();
  return (
    <View
      style={{ flexDirection: "row", justifyContent: "space-between", gap: 3 }}
    >
      {moods.map((m) => (
        <Pressable
          key={m}
          accessibilityRole="button"
          accessibilityLabel={m}
          accessibilityState={{ selected: value === m }}
          onPress={() => onChange(value === m ? null : m)}
          style={{
            alignItems: "center",
            gap: 7,
            paddingVertical: 8,
            borderBottomWidth: 2,
            borderBottomColor: value === m ? c.ink : "transparent",
            flex: 1,
          }}
        >
          <MoodFace mood={m} size={38} />
          <JListText style={{ fontSize: 11, textTransform: "capitalize" }}>
            {m}
          </JListText>
        </Pressable>
      ))}
    </View>
  );
}
export const journalStyles = StyleSheet.create({
  heading: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 23,
    lineHeight: 31,
    letterSpacing: -0.6,
  },
  eyebrow: { fontSize: 11, letterSpacing: 1.5 },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  input: {
    fontFamily: "Nunito_500Medium",
    fontSize: 17,
    lineHeight: 26,
    textAlignVertical: "top",
    padding: 0,
  },
});
