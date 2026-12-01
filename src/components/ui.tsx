import {
  Children,
  isValidElement,
  ComponentProps,
  PropsWithChildren,
  useEffect,
  useState,
} from "react";
import { useToast } from "./Toast";
import {
  ActivityIndicator,
  Image,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useTheme } from "../theme/useTheme";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { ZodError } from "zod";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type IconName = ComponentProps<typeof Ionicons>["name"];
export function Icon({
  name,
  size = 22,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string | null;
}) {
  const t = useTheme();
  return <Ionicons name={name} size={size} color={color ?? t.text} />;
}
export function Label({
  children,
  style,
  muted = false,
  ...props
}: PropsWithChildren<
  TextProps & { style?: StyleProp<TextStyle>; muted?: boolean }
>) {
  const t = useTheme();
  return (
    <Text
      {...props}
      style={[styles.text, { color: muted ? t.muted : t.text }, style]}
    >
      {children}
    </Text>
  );
}
export function Title({
  children,
  small = false,
}: PropsWithChildren<{ small?: boolean }>) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[styles.title, { color: t.text, fontSize: small ? 21 : 29 }]}
    >
      {children}
    </Text>
  );
}
export function Screen({
  children,
  title,
  subtitle,
  back = true,
  action,
  scroll = true,
}: PropsWithChildren<{
  title?: string;
  subtitle?: string;
  back?: boolean;
  action?: React.ReactNode;
  scroll?: boolean;
}>) {
  const t = useTheme();
  const body = (
    <View style={styles.content}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          marginBottom: 14,
        }}
      >
        <Image
          source={require("../../assets/brand/icon.png")}
          style={{ width: 26, height: 26, borderRadius: 7 }}
        />
        <Label
          style={{ fontFamily: "Nunito_800ExtraBold", letterSpacing: -0.5 }}
        >
          Daywrite
        </Label>
      </View>
      {(title || back) && (
        <View style={styles.header}>
          {back && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/(tabs)")
              }
              style={styles.iconButton}
            >
              <Icon name="arrow-back" />
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            {title && <Title>{title}</Title>}
            {subtitle && (
              <Label muted style={{ marginTop: 6 }}>
                {subtitle}
              </Label>
            )}
          </View>
          {action}
        </View>
      )}
      {children}
    </View>
  );
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: t.background }}
    >
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 112 }}
        >
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}
export function Card({
  children,
  style,
  onPress,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; onPress?: () => void }>) {
  const t = useTheme();
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  const system = useReducedMotion();
  const entering = preference || system ? undefined : FadeInDown.duration(220);
  return onPress ? (
    <AnimatedPressable
      entering={entering}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => [
        styles.card,
        {
          backgroundColor: t.surface,
          borderColor: t.border,
          opacity: pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {compactActions(children)}
    </AnimatedPressable>
  ) : (
    <Animated.View
      entering={entering}
      style={[
        styles.card,
        { backgroundColor: t.surface, borderColor: t.border },
        style,
      ]}
    >
      {compactActions(children)}
    </Animated.View>
  );
}
export function Button({
  label,
  onPress,
  icon,
  variant = "primary",
  disabled = false,
  loading = false,
  style,
  selected = false,
}: {
  label: string;
  onPress: () => unknown | Promise<unknown>;
  icon?: IconName;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  selected?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const foreground = selected
    ? t.surface
    : variant === "danger"
      ? "#B33D48"
      : variant === "primary"
        ? t.onPrimary
        : t.strong;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{
        disabled: disabled || loading,
        busy: loading,
        selected,
      }}
      disabled={disabled || loading}
      onPress={() => {
        if (Platform.OS !== "web")
          void Haptics.selectionAsync().catch(() => {});
        void onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: selected
            ? t.strong
            : variant === "primary"
              ? t.primary
              : variant === "secondary"
                ? t.secondary
                : variant === "danger"
                  ? "#FBE8E8"
                  : "transparent",
          borderColor:
            variant === "secondary" || variant === "outline"
              ? t.border
              : "transparent",
          borderWidth: 1,
          opacity: disabled || loading ? 0.5 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        icon && <Icon name={icon} color={foreground} />
      )}
      <Label
        style={{
          fontFamily: "Nunito_700Bold",
          color: foreground,
          textAlign: "left",
          fontSize: 14,
          flexShrink: 1,
        }}
      >
        {label}
      </Label>
    </Pressable>
  );
}
export function Field({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 7, marginVertical: 8 }}>
      <Label style={{ fontFamily: "Nunito_700Bold", fontSize: 14 }}>
        {label}
      </Label>
      <TextInput
        placeholderTextColor={t.muted}
        accessibilityLabel={label}
        {...props}
        style={[
          styles.input,
          {
            backgroundColor: t.surface,
            color: t.text,
            borderColor: error ? "#B33D48" : t.border,
          },
          props.style,
        ]}
      />
      {error && (
        <Label style={{ color: "#B33D48", fontSize: 13 }}>{error}</Label>
      )}
    </View>
  );
}
export function Chip({
  label,
  selected = false,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? t.primary : t.surface,
          borderColor: selected ? t.primary : t.border,
        },
      ]}
    >
      {icon && (
        <Icon name={icon} size={16} color={selected ? t.onPrimary : t.text} />
      )}
      <Label
        style={{
          fontSize: 13,
          fontFamily: "Nunito_700Bold",
          color: selected ? t.onPrimary : t.text,
        }}
      >
        {label}
      </Label>
    </Pressable>
  );
}
export function Progress({
  value,
  label,
  color,
}: {
  value: number;
  label?: string;
  color?: string;
}) {
  const t = useTheme();
  const percent = Math.min(
    100,
    Math.max(0, Number.isFinite(value) ? value : 0),
  );
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  const system = useReducedMotion();
  const display = useSharedValue(percent);
  useEffect(() => {
    display.value = withTiming(percent, {
      duration: preference || system ? 0 : 350,
    });
  }, [percent, preference, system, display]);
  const animated = useAnimatedStyle(() => ({
    width: `${display.value}%` as `${number}%`,
  }));
  return (
    <View
      accessible
      accessibilityLabel={label ?? `${Math.round(percent)} percent progress`}
      style={{ gap: 6 }}
    >
      <View
        style={{
          height: 7,
          borderRadius: 8,
          backgroundColor: t.secondary,
          overflow: "hidden",
        }}
      >
        <Animated.View
          style={[
            { height: 7, borderRadius: 8, backgroundColor: color ?? t.strong },
            animated,
          ]}
        />
      </View>
    </View>
  );
}
export function Section({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View
      style={[
        styles.row,
        { justifyContent: "space-between", marginTop: 26, marginBottom: 12 },
      ]}
    >
      <Label style={{ fontSize: 20, fontFamily: "Nunito_800ExtraBold" }}>
        {title}
      </Label>
      {action && (
        <Pressable accessibilityRole="button" onPress={onPress} hitSlop={12}>
          <Label style={{ fontSize: 13, fontFamily: "Nunito_700Bold" }}>
            {action} →
          </Label>
        </Pressable>
      )}
    </View>
  );
}
export function Empty({
  icon = "leaf-outline",
  title,
  description,
  action,
  onPress,
}: {
  icon?: IconName;
  title: string;
  description: string;
  action?: string;
  onPress?: () => void;
}) {
  const t = useTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: 34, gap: 12 }}>
      <View style={[styles.iconDisc, { backgroundColor: t.secondary }]}>
        <Icon name={icon} size={30} color={t.strong} />
      </View>
      <Title small>{title}</Title>
      <Label muted style={{ textAlign: "center", maxWidth: 320 }}>
        {description}
      </Label>
      {action && onPress && <Button label={action} onPress={onPress} />}
    </Card>
  );
}
export function useTask() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (
    fn: () => unknown | Promise<unknown>,
    successMessage?: string,
  ) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      if (successMessage) toast(successMessage);
      return true;
    } catch (e) {
      const message =
        e instanceof ZodError
          ? (e.issues[0]?.message ?? "Please check your entries.")
          : e instanceof Error
            ? e.message
            : "Something went wrong. Your saved work is still here.";
      setError(message);
      toast(message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}
export function ErrorText({ message }: { message?: string | null }) {
  const t = useTheme();
  return message ? (
    <Label
      accessibilityLiveRegion="polite"
      style={{ color: t.error, marginVertical: 10 }}
    >
      {message}
    </Label>
  ) : null;
}
export function confirmAction(
  title: string,
  message: string,
  action: () => void,
) {
  if (Platform.OS === "web") {
    if (globalThis.confirm(`${title}\n${message}`)) action();
  } else
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", style: "destructive", onPress: action },
    ]);
}
export const styles = StyleSheet.create({
  content: {
    width: "100%",
    maxWidth: 780,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 20,
    gap: 4,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 24,
  },
  text: { fontFamily: "Nunito_500Medium", fontSize: 15, lineHeight: 23 },
  title: {
    fontFamily: "Nunito_800ExtraBold",
    letterSpacing: -1.1,
    lineHeight: 42,
  },
  card: {
    borderWidth: 0,
    borderBottomWidth: 1,
    borderRadius: 10,
    padding: 14,
    gap: 9,
  },
  chip: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  button: {
    minHeight: 44,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 8,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 10,
    fontFamily: "Nunito_500Medium",
    fontSize: 16,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  iconButton: {
    height: 46,
    width: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  iconDisc: {
    height: 54,
    width: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 11,
    letterSpacing: 1.8,
    textTransform: "uppercase",
  },
  divider: { height: 1, marginVertical: 12 },
});

function compactActions(children: React.ReactNode) {
  const items = Children.toArray(children);
  const output: React.ReactNode[] = [];
  for (let i = 0; i < items.length; i++) {
    const child = items[i];
    if (isValidElement(child) && child.type === Button) {
      const group: React.ReactNode[] = [child];
      while (i + 1 < items.length) {
        const next = items[i + 1];
        if (!isValidElement(next) || next.type !== Button) break;
        group.push(next);
        i++;
      }
      output.push(
        <View
          key={`actions-${i}`}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
        >
          {group.map((button, index) => (
            <View
              key={index}
              style={{ width: group.length > 1 ? "48%" : "100%" }}
            >
              {button}
            </View>
          ))}
        </View>,
      );
    } else output.push(child);
  }
  return output;
}
