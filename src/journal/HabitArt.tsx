import { useEffect } from "react";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { JListText, useJournalMotion } from "./ui";
export const habitArt = {
  walk: "👟",
  book: "📖",
  water: "💧",
  music: "🎵",
  plant: "🌱",
  sun: "☀️",
} as const;
export function HabitArt({
  icon = "plant",
  size = 24,
}: {
  icon?: keyof typeof habitArt;
  size?: number;
}) {
  const motion = useJournalMotion();
  const lift = useSharedValue(0);
  useEffect(() => {
    if (motion)
      lift.value = withRepeat(withTiming(-2, { duration: 1150 }), -1, true);
    return () => {
      cancelAnimation(lift);
      lift.value = 0;
    };
  }, [lift, motion]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }],
  }));
  return (
    <Animated.View style={style}>
      <JListText style={{ fontSize: size, lineHeight: size + 8 }}>
        {habitArt[icon]}
      </JListText>
    </Animated.View>
  );
}
