import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { Tabs } from "expo-router";
import { useJournalColors } from "../../src/journal/ui";
import { AppIcon } from "../../src/journal/AppIcon";
import type { AppIconName } from "../../src/journal/iconTypes";

export default function TabsLayout() {
  const c = useJournalColors();
  const t = {
    surface: c.surface,
    strong: c.ink,
    muted: c.muted,
    border: c.line,
    background: c.bg,
  };
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const barWidth = Math.min(width - 48, 420);
  const systemReduced = useReducedMotion();
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  const reduced = systemReduced || preference;
  const [presses, setPresses] = useState({
    today: 0,
    logs: 0,
    insights: 0,
    settings: 0,
  });
  const press = (name: keyof typeof presses) =>
    setPresses((current) => ({ ...current, [name]: current[name] + 1 }));
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: reduced ? "none" : "fade",
        tabBarActiveTintColor: t.strong,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: {
          position: "absolute",
          left: (width - barWidth) / 2,
          right: (width - barWidth) / 2,
          width: barWidth,
          bottom: Math.max(12, insets.bottom),
          borderRadius: 26,
          borderWidth: 0.5,
          elevation: 3,
          backgroundColor: t.surface,
          borderTopColor: t.border,
          paddingTop: 9,
          height: 68,
          minHeight: 68,
          paddingBottom: 8,
        },
        tabBarLabelStyle: {
          fontFamily: "Nunito_700Bold",
          fontSize: 11,
          paddingBottom: 5,
        },
        sceneStyle: { backgroundColor: t.background },
      }}
    >
      <Tabs.Screen
        name="index"
        listeners={{ tabPress: () => press("today") }}
        options={{
          title: "Today",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              focused={focused}
              name="today"
              trigger={presses.today}
              color={typeof color === "string" ? color : t.muted}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="logs"
        listeners={{ tabPress: () => press("logs") }}
        options={{
          title: "Logs",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              name="logs"
              trigger={presses.logs}
              color={typeof color === "string" ? color : c.ink}
              size={size}
              focused={focused}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="insights"
        listeners={{ tabPress: () => press("insights") }}
        options={{
          title: "Insights",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              name="insights"
              trigger={presses.insights}
              focused={focused}
              color={typeof color === "string" ? color : c.ink}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        listeners={{ tabPress: () => press("settings") }}
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              focused={focused}
              name="settings"
              trigger={presses.settings}
              color={typeof color === "string" ? color : t.muted}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}

function TabGlyph({
  focused,
  name,
  color,
  size,
  trigger,
}: {
  focused: boolean;
  name: AppIconName;
  color: string;
  size: number;
  trigger: number;
}) {
  return (
    <AppIcon
      name={name}
      color={color}
      size={size}
      active={focused}
      trigger={trigger}
    />
  );
}
