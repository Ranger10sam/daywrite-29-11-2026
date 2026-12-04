import {
  PropsWithChildren,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Image,
  StyleSheet,
  TextProps,
  useColorScheme,
  Animated,
  Platform,
  Modal,
  PanResponder,
  KeyboardAvoidingView,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { router, useIsFocused } from "expo-router";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { moods, type Entry } from "./model";
import { hasPro } from "../core/engine";
import {
  cachedMoodAsset,
  moodImages,
  subscribeToMoodAssets,
} from "./moodAssets";
import { ToastViewport } from "../components/Toast";
import { StaticAppIcon as AppIcon } from "./StaticAppIcon";
export function useJournalMotion() {
  const system = useReducedMotion();
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  return !(system || preference);
}
export function useJournalColors() {
  const mode = useDaywriteStore((s) => s.data.preferences.appearance);
  const system = useColorScheme();
  const theme = useDaywriteStore((s) => s.data.preferences.theme);
  const entitlement = useDaywriteStore((s) => s.entitlement);
  return useMemo(() => {
    const dark = mode === "dark" || (mode !== "light" && system === "dark");
    const base = dark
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
    const selected =
      ["mint", "sage", "midnight"].includes(theme) || hasPro(entitlement)
        ? theme
        : "mint";
    const accents =
      selected === "sage"
        ? {
            lavender: dark ? "#6A9B87" : "#547965",
            soft: dark ? "#30483F" : "#E1EDE3",
            orange: "#B7CC98",
            bg: dark ? "#202B26" : "#F2F6EF",
          }
        : selected === "sunrise"
          ? {
              lavender: "#B57A75",
              soft: dark ? "#503C3B" : "#F7E3D8",
              orange: "#F0AE83",
              bg: dark ? "#2D2426" : "#FFF4EC",
            }
          : selected === "aurora"
            ? {
                lavender: "#8F82BE",
                soft: dark ? "#3F3756" : "#EBE2FA",
                orange: "#C9B2EC",
                bg: dark ? "#262334" : "#F6F1FC",
              }
            : {};
    return {
      ...base,
      ...accents,
      dark,
      primaryButton:
        selected === "sage"
          ? "#506D42"
          : selected === "aurora"
            ? "#68538C"
            : "#AD4C20",
    };
  }, [mode, system, theme, entitlement]);
}
export function JournalTransition({
  children,
  changeKey,
}: PropsWithChildren<{ changeKey: string }>) {
  const motion = useJournalMotion();
  const [progress] = useState(() => new Animated.Value(1));
  const previousKey = useRef(changeKey);
  useEffect(() => {
    const changed = previousKey.current !== changeKey;
    previousKey.current = changeKey;
    if (!motion || !changed) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 180,
      isInteraction: false,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [changeKey, motion, progress]);
  return (
    <Animated.View
      style={{
        gap: 20,
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [5, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
const SheetPanel = Animated.createAnimatedComponent(KeyboardAvoidingView);
export function JournalModal({
  children,
  visible = true,
  onClose,
  title = "Your journal",
  onBack,
  busy = false,
  compact = false,
  keyboardFocus = false,
}: PropsWithChildren<{
  visible?: boolean;
  onClose: () => void;
  title?: string;
  onBack?: () => void;
  busy?: boolean;
  compact?: boolean;
  keyboardFocus?: boolean;
}>) {
  const c = useJournalColors();
  const motion = useJournalMotion();
  const insets = useSafeAreaInsets();
  const [drag] = useState(() => new Animated.Value(0));
  const responder = useMemo(() => {
    const reset = () =>
      Animated.spring(drag, { toValue: 0, useNativeDriver: false }).start();
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !busy,
      onPanResponderMove: (_, gesture) =>
        drag.setValue(Math.max(0, gesture.dy)),
      onPanResponderRelease: (_, gesture) => {
        if (
          !busy &&
          (gesture.dy >= 48 || (gesture.dy > 14 && gesture.vy > 0.7))
        ) {
          drag.setValue(0);
          onClose();
        } else reset();
      },
      onPanResponderTerminate: reset,
    });
  }, [busy, drag, onClose]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType={motion ? "fade" : "none"}
      statusBarTranslucent={!keyboardFocus}
      onRequestClose={() => {
        if (!busy) (onBack || onClose)();
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(12,14,24,0.76)",
          paddingHorizontal: 0,
          paddingTop:
            Platform.OS === "android" && keyboardFocus
              ? 12
              : Math.max(insets.top + 8, 18),
          paddingBottom: 0,
          justifyContent: "flex-end",
          alignItems: "center",
        }}
      >
        <Pressable
          accessible={false}
          disabled={busy}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <SheetPanel
          testID="journal-modal-panel"
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            width: "100%",
            maxWidth: 600,
            transform: [{ translateY: drag }],
            maxHeight: "94%",
            minHeight: 0,
            flex: compact ? undefined : 1,
            backgroundColor: c.bg,
            paddingBottom: Math.max(insets.bottom, 8),
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: c.line,
          }}
        >
          <View
            testID="journal-modal-handle"
            {...responder.panHandlers}
            style={{ height: 26, justifyContent: "center" }}
          >
            <View
              style={{
                alignSelf: "center",
                width: 44,
                height: 4,
                borderRadius: 2,
                backgroundColor: c.line,
              }}
            />
          </View>
          <View
            style={{
              padding: 16,
              flexDirection: "row",
              alignItems: "center",
              borderBottomWidth: 1,
              borderBottomColor: c.line,
            }}
          >
            {onBack && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                disabled={busy}
                onPress={onBack || onClose}
                style={{ padding: 8 }}
              >
                <AppIcon name="back" color={c.ink} />
              </Pressable>
            )}
            <JListText
              style={{
                flex: 1,
                fontFamily: "Nunito_800ExtraBold",
                fontSize: 21,
              }}
            >
              {title}
            </JListText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close journal"
              disabled={busy}
              onPress={onClose}
              style={{ padding: 8 }}
            >
              <AppIcon name="close" color={c.ink} />
            </Pressable>
          </View>
          {children}
        </SheetPanel>
        <ToastViewport />
      </View>
    </Modal>
  );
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
  breadcrumb,
  hideBrand = false,
}: PropsWithChildren<{
  title?: string;
  back?: boolean;
  onBack?: () => void;
  breadcrumb?: string;
  hideBrand?: boolean;
}>) {
  const c = useJournalColors();
  const focused = useIsFocused();
  return (
    <SafeAreaView
      aria-hidden={!focused}
      pointerEvents={focused ? "auto" : "none"}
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
        {!hideBrand && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
            {back && (
              <Pressable
                android_ripple={{ color: "#858BB025" }}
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
                <AppIcon name="back" size={23} color={c.ink} />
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
        )}
        {!!breadcrumb && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to Settings"
            onPress={onBack}
            android_ripple={{ color: "#858BB025" }}
            style={{ alignSelf: "flex-start", paddingVertical: 4 }}
          >
            <JListText
              accessibilityRole="header"
              style={{
                fontSize: 14,
                lineHeight: 21,
                color: c.muted,
                fontFamily: "Nunito_700Bold",
              }}
            >
              {breadcrumb}
            </JListText>
          </Pressable>
        )}
        {!!title && !breadcrumb && (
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
      android_ripple={{ color: "#858BB025" }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        borderRadius: 24,
        padding: 13,
        backgroundColor: secondary ? c.soft : c.primaryButton,
        opacity: disabled ? 0.45 : 1,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <JListText
        style={{
          color: secondary ? c.ink : "#FFFFFF",
          fontFamily: "Nunito_700Bold",
          textAlign: "center",
        }}
      >
        {label}
      </JListText>
    </Pressable>
  );
}
export function MoodFace({
  mood,
  size = 48,
  animate = true,
}: {
  mood: (typeof moods)[number];
  size?: number;
  animate?: boolean;
}) {
  const motion = useJournalMotion();
  const isAnimated = motion && animate;
  const source = isAnimated
    ? moodImages[mood].animated
    : moodImages[mood].still;
  const cachedUri = useSyncExternalStore(
    subscribeToMoodAssets,
    () => cachedMoodAsset(source),
    () => undefined,
  );
  return (
    <Image
      testID={`mood-${mood}-${isAnimated ? "animated" : "still"}`}
      source={cachedUri ? { uri: cachedUri } : source}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessible={false}
    />
  );
}

export function MoodPicker({
  value,
  onChange,
}: {
  value: Entry["mood"];
  onChange: (mood: Entry["mood"]) => void;
}) {
  return (
    <View
      style={{ flexDirection: "row", justifyContent: "space-between", gap: 3 }}
    >
      {moods.map((m) => (
        <Pressable
          android_ripple={{ color: "#858BB025" }}
          key={m}
          accessibilityRole="button"
          accessibilityLabel={m}
          accessibilityState={{ selected: value === m }}
          onPress={() => onChange(value === m ? null : m)}
          style={{
            alignItems: "center",
            gap: 6,
            paddingVertical: 6,
            flex: 1,
          }}
        >
          <View
            style={{
              padding: 5,
              borderRadius: 30,

              transform: [{ scale: value === m ? 1.12 : 1 }],
            }}
          >
            <MoodFace mood={m} size={32} />
          </View>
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
