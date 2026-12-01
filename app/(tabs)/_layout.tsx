import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { useEffect, useState, ComponentProps } from "react";
import { Animated, useWindowDimensions, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useJournalColors } from "../../src/journal/ui";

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
        options={{
          title: "Today",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              focused={focused}
              name="sunny-outline"
              color={typeof color === "string" ? color : t.muted}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="logs"
        options={{
          title: "Logs",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              name="book-outline"
              color={typeof color === "string" ? color : c.ink}
              size={size}
              focused={focused}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="insights"
        options={{
          title: "Insights",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              name="sparkles-outline"
              focused={focused}
              color={typeof color === "string" ? color : c.ink}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              focused={focused}
              name="options-outline"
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
  ...props
}: ComponentProps<typeof Ionicons> & { focused: boolean }) {
  const [scale] = useState(() => new Animated.Value(1));
  const systemReduced = useReducedMotion();
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  const reduced = systemReduced || preference;
  useEffect(() => {
    const animation = Animated.spring(scale, {
      toValue: focused ? 1.12 : 1,
      useNativeDriver: Platform.OS !== "web",
      damping: 15,
      stiffness: 180,
    });
    if (reduced) scale.setValue(1);
    else animation.start();
    return () => animation.stop();
  }, [focused, reduced, scale]);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons {...props} />
    </Animated.View>
  );
}
