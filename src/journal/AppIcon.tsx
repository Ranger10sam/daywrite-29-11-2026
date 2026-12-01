import { useEffect, useRef, useState } from "react";
import { Animated, Platform } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useDaywriteStore } from "../store/useDaywriteStore";
import type { AppIconProps } from "./iconTypes";
import { StaticAppIcon } from "./StaticAppIcon";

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
      <StaticAppIcon name={name} color={color} size={size} />
    </Animated.View>
  );
}
