import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { useJournalMotion } from "./ui";
import type { AppIconName } from "./iconTypes";

// Native adaptations of sun, book-text, chart-no-axes-column-increasing
// and settings from https://github.com/pqoqubbw/icons (see third-party notice).
const rays = [
  "M12 2v2",
  "m19.07 4.93-1.41 1.41",
  "M20 12h2",
  "m17.66 17.66 1.41 1.41",
  "M12 20v2",
  "m6.34 17.66-1.41 1.41",
  "M2 12h2",
  "m4.93 4.93 1.41 1.41",
];
const MotionPath = Animated.createAnimatedComponent(Path);

function Stroke({
  d,
  index,
  clock,
  length,
}: {
  d: string;
  index: number;
  clock: SharedValue<number>;
  length?: number;
}) {
  const animatedProps = useAnimatedProps<{
    opacity: number;
    strokeDashoffset: number;
  }>(() => {
    const t = clock.value;
    const start = 0.12 + index * 0.05;
    const amount = interpolate(
      t,
      [0, 0.1, start, start + 0.18, 1],
      [1, 0.2, 0.2, 1, 1],
      "clamp",
    );
    return length
      ? { strokeDashoffset: length * (1 - amount) }
      : { opacity: amount };
  });
  return (
    <MotionPath d={d} strokeDasharray={length} animatedProps={animatedProps} />
  );
}

export function AnimatedTabIcon({
  name,
  color,
  active,
}: {
  name: AppIconName;
  color: string;
  active: boolean;
}) {
  const motion = useJournalMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (active && motion) {
      // Schedule on the UI thread after focus. Navigation never waits for the icon.
      clock.value = withDelay(
        240,
        withRepeat(withTiming(1, { duration: 2200 }), -1),
      );
    }
    return () => {
      cancelAnimation(clock);
      clock.value = 0;
    };
  }, [active, clock, motion]);

  const style = useAnimatedStyle(() => {
    const t = clock.value;
    const rotation =
      name === "settings"
        ? interpolate(t, [0, 0.5, 1], [0, 180, 360])
        : name === "logs"
          ? interpolate(t, [0, 0.1, 0.2, 0.3, 0.45, 1], [0, -8, 8, -8, 0, 0])
          : 0;
    return { transform: [{ rotate: rotation + "deg" }] };
  });

  return (
    <Animated.View style={style} accessible={false}>
      <Svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {name === "today" && (
          <>
            <Circle cx={12} cy={12} r={4} />
            {rays.map((d, index) => (
              <Stroke key={d} d={d} index={index} clock={clock} />
            ))}
          </>
        )}
        {name === "logs" && (
          <>
            <Path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
            <Path d="M8 11h8M8 7h6" />
          </>
        )}
        {name === "insights" &&
          [4, 10, 16].map((length, index) => (
            <Stroke
              key={length}
              d={`M${6 + 6 * index} 20v-${length}`}
              length={length}
              index={index}
              clock={clock}
            />
          ))}
        {name === "settings" && (
          <>
            <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <Circle cx={12} cy={12} r={3} />
          </>
        )}
      </Svg>
    </Animated.View>
  );
}
