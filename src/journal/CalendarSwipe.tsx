import type { PropsWithChildren } from "react";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { View } from "react-native";

export function CalendarSwipe({
  children,
  onPage,
}: PropsWithChildren<{ onPage: (direction: number) => void }>) {
  const swipe = Gesture.Pan()
    .activeOffsetX([-18, 18])
    .failOffsetY([-14, 14])
    .runOnJS(true)
    .onEnd(({ translationX, velocityX }) => {
      if (Math.abs(translationX) >= 36 || Math.abs(velocityX) >= 350)
        onPage(translationX > 0 ? -1 : 1);
    });
  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View collapsable={false}>{children}</View>
    </GestureDetector>
  );
}
