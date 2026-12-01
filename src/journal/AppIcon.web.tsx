import { useEffect, useRef } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { SunIcon } from "@animateicons/react/lucide/sun-icon";
import { BookOpenIcon } from "@animateicons/react/lucide/book-open-icon";
import { SparklesIcon } from "@animateicons/react/lucide/sparkles-icon";
import { SettingsIcon } from "@animateicons/react/lucide/settings-icon";
import { UserRoundIcon } from "@animateicons/react/lucide/user-round-icon";
import { PaletteIcon } from "@animateicons/react/lucide/palette-icon";
import { ShieldCheckIcon } from "@animateicons/react/lucide/shield-check-icon";
import { InfoIcon } from "@animateicons/react/lucide/info-icon";
import { ArrowLeftIcon } from "@animateicons/react/lucide/arrow-left-icon";
import { ArrowRightIcon } from "@animateicons/react/lucide/arrow-right-icon";
import { XIcon } from "@animateicons/react/lucide/x-icon";
import { MicIcon } from "@animateicons/react/lucide/mic-icon";
import { LightbulbIcon } from "@animateicons/react/lucide/lightbulb-icon";
import { ArrowUpRightIcon } from "@animateicons/react/lucide/arrow-up-right-icon";
import { useDaywriteStore } from "../store/useDaywriteStore";
import type { AppIconName, AppIconProps } from "./iconTypes";

const icons = {
  today: SunIcon,
  logs: BookOpenIcon,
  insights: SparklesIcon,
  settings: SettingsIcon,
  account: UserRoundIcon,
  appearance: PaletteIcon,
  privacy: ShieldCheckIcon,
  about: InfoIcon,
  back: ArrowLeftIcon,
  next: ArrowRightIcon,
  close: XIcon,
  mic: MicIcon,
  learning: LightbulbIcon,
  open: ArrowUpRightIcon,
} satisfies Record<AppIconName, typeof SunIcon>;

export function AppIcon({
  name,
  color,
  size = 24,
  active = false,
  trigger = 0,
}: AppIconProps) {
  const systemReduced = useReducedMotion();
  const preference = useDaywriteStore((s) => s.data.preferences.reducedMotion);
  const icon = useRef<{ startAnimation(): void; stopAnimation(): void }>(null);
  const previous = useRef(trigger);
  useEffect(() => {
    const triggered = trigger !== previous.current;
    previous.current = trigger;
    if (systemReduced || preference) {
      icon.current?.stopAnimation();
    } else if (active || triggered) {
      icon.current?.startAnimation();
    } else {
      icon.current?.stopAnimation();
    }
  }, [active, preference, systemReduced, trigger]);
  const Icon = icons[name];
  return (
    <View aria-hidden pointerEvents="none">
      <Icon ref={icon} size={size} color={color} isAnimated={false} />
    </View>
  );
}
