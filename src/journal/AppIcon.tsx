import { useEffect, useRef, useState } from "react";
import { Animated, Platform } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useReducedMotion } from "react-native-reanimated";
import { useDaywriteStore } from "../store/useDaywriteStore";
import type { AppIconName, AppIconProps } from "./iconTypes";
import type { ReactNode } from "react";

// AnimateIcons' Lucide shapes, rendered with native SVG and native motion.
const icons: Record<AppIconName, ReactNode> = {
  today: (
    <>
      <Circle cx="12" cy="12" r="4" />
      <Path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </>
  ),
  logs: (
    <>
      <Path d="M12 5v16" />
      <Path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" />
    </>
  ),
  insights: (
    <>
      <Path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594zM20 2v4m2-2h-4" />
      <Circle cx="4" cy="20" r="2" />
    </>
  ),
  settings: (
    <>
      <Path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <Circle cx="12" cy="12" r="3" />
    </>
  ),
  account: (
    <>
      <Circle cx="12" cy="8" r="5" />
      <Path d="M20 21a8 8 0 0 0-16 0" />
    </>
  ),
  appearance: (
    <>
      <Path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" />
      <Circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
      <Circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
      <Circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
      <Circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
    </>
  ),
  privacy: (
    <>
      <Path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <Path d="m9 12 2 2 4-4" />
    </>
  ),
  about: (
    <>
      <Circle cx="12" cy="12" r="10" />
      <Path d="M12 16v-4M12 8h.01" />
    </>
  ),
  back: <Path d="m12 19-7-7 7-7M19 12H5" />,
  next: <Path d="M5 12h14m-7-7 7 7-7 7" />,
  close: <Path d="M18 6 6 18M6 6l12 12" />,
  mic: (
    <>
      <Rect x="9" y="2" width="6" height="13" rx="3" />
      <Path d="M12 19v3M19 10v2a7 7 0 0 1-14 0v-2" />
    </>
  ),
  learning: (
    <>
      <Path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" />
    </>
  ),
  open: <Path d="M7 7h10v10M7 17 17 7" />,
};

export function AppIcon({
  name,
  color,
  size = 24,
  active = false,
  trigger = 0,
}: AppIconProps) {
  const systemReduced = useReducedMotion();
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  const [scale] = useState(() => new Animated.Value(1));
  const previous = useRef(trigger);
  useEffect(() => {
    const triggered = trigger !== previous.current;
    previous.current = trigger;
    if (systemReduced || preference) {
      scale.stopAnimation();
      scale.setValue(1);
      return;
    }
    if (!active && !triggered) {
      scale.stopAnimation();
      scale.setValue(1);
      return;
    }
    const animation = Animated.sequence([
      Animated.timing(scale, {
        toValue: 1.18,
        duration: 100,
        isInteraction: false,
        useNativeDriver: Platform.OS !== "web",
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 12,
        isInteraction: false,
        stiffness: 180,
        useNativeDriver: Platform.OS !== "web",
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [active, preference, scale, systemReduced, trigger]);
  return (
    <Animated.View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ transform: [{ scale }] }}
    >
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        color={color}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icons[name]}
      </Svg>
    </Animated.View>
  );
}
