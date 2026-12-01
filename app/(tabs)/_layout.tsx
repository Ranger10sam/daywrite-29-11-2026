import { useEffect, useState, ComponentProps } from "react";
import { Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../src/theme/useTheme";

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: reduced ? "none" : "fade",
        tabBarActiveTintColor: t.strong,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: {
          position: "absolute",
          left: 16,
          right: 16,
          bottom: Math.max(12, insets.bottom),
          borderRadius: 26,
          borderWidth: 1,
          elevation: 8,
          backgroundColor: t.surface,
          borderTopColor: t.border,
          paddingTop: 9,
          height: 68,
          minHeight: 68,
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
        name="journeys"
        options={{
          title: "Journeys",
          tabBarIcon: ({ color, size, focused }) => (
            <TabGlyph
              focused={focused}
              name="trail-sign-outline"
              color={typeof color === "string" ? color : t.muted}
              size={size}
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
              focused={focused}
              name="stats-chart-outline"
              color={typeof color === "string" ? color : t.muted}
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
  const reduced = useReducedMotion();
  useEffect(() => {
    const animation = Animated.spring(scale, {
      toValue: focused ? 1.12 : 1,
      useNativeDriver: true,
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
