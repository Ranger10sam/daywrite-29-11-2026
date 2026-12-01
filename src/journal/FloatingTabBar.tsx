import { memo, useEffect, useState } from "react";
import {
  View,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  Keyboard,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "expo-router/tabs";
import { AppIcon } from "./AppIcon";
import type { AppIconName } from "./iconTypes";
import { JListText, useJournalColors } from "./ui";
export const journalTabs: Record<string, { label: string; icon: AppIconName }> =
  {
    index: { label: "Today", icon: "today" },
    logs: { label: "Logs", icon: "logs" },
    insights: { label: "Insights", icon: "insights" },
    profile: { label: "Settings", icon: "settings" },
  };
export function floatingBarWidth(width: number) {
  return Math.min(Math.max(0, width - 48), 420);
}
export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  descriptors,
}: BottomTabBarProps) {
  const c = useJournalColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboard(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboard(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (keyboard) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { bottom: Math.max(12, insets.bottom) }]}
    >
      <View
        accessibilityRole="tablist"
        testID="journal-floating-tab-bar"
        style={[
          styles.bar,
          {
            width: floatingBarWidth(width),
            backgroundColor: c.surface,
            borderColor: c.line,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const tab = journalTabs[route.name];
          if (!tab) return null;
          const options = descriptors[route.key]?.options;
          return (
            <FloatingTab
              key={route.key}
              label={tab.label}
              icon={tab.icon}
              focused={state.index === index}
              color={state.index === index ? c.ink : c.muted}
              testID={options?.tabBarButtonTestID}
              onPress={() => {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (event.defaultPrevented) return;
                if (state.index !== index) navigateToTab(route.key);
              }}
              onLongPress={() =>
                emitter.emit({ type: "tabLongPress", target: route.key })
              }
            />
          );
        })}
      </View>
    </View>
  );
}
const FloatingTab = memo(function FloatingTab({
  label,
  icon,
  focused,
  color,
  onPress,
  onLongPress,
  testID,
}: {
  label: string;
  icon: AppIconName;
  focused: boolean;
  color: string;
  onPress: () => void;
  onLongPress: () => void;
  testID?: string;
}) {
  // Replay state belongs to this button, never to the navigator or scene tree.
  const [trigger, setTrigger] = useState(0);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      testID={testID}
      onPress={() => {
        onPress();
        setTrigger((n) => n + 1);
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.7 : 1 }]}
    >
      <AppIcon
        name={icon}
        color={color}
        size={24}
        active={focused}
        trigger={trigger}
      />
      <JListText
        style={{
          fontFamily: "Nunito_700Bold",
          fontSize: 11,
          lineHeight: 15,
          color,
          textAlign: "center",
        }}
      >
        {label}
      </JListText>
    </Pressable>
  );
});
const styles = StyleSheet.create({
  overlay: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    height: 68,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 26,
    elevation: 3,
    ...Platform.select({
      ios: {
        shadowColor: "#161623",
        shadowOpacity: 0.06,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
    }),
  },
  tab: {
    flex: 1,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
});
