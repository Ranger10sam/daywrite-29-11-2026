import { Tabs } from "expo-router";
import { useJournalColors } from "../../src/journal/ui";
import { FloatingTabBar } from "../../src/journal/FloatingTabBar";
import type { BottomTabBarProps } from "expo-router/tabs";

const renderTabBar = (props: BottomTabBarProps) => (
  <FloatingTabBar {...props} />
);

export default function TabsLayout() {
  const c = useJournalColors();
  return (
    <Tabs
      tabBar={renderTabBar}
      screenOptions={{
        headerShown: false,
        // Tab scenes switch immediately. Icon motion runs separately.
        animation: "none",
        freezeOnBlur: false,
        // Prepare the four tab scenes once, instead of mounting a scene on its first tap.
        lazy: false,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Today" }} />
      <Tabs.Screen name="logs" options={{ title: "Logs" }} />
      <Tabs.Screen name="insights" options={{ title: "Insights" }} />
      <Tabs.Screen name="profile" options={{ title: "Settings" }} />
    </Tabs>
  );
}
