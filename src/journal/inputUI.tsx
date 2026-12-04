import { useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ScrollViewProps,
} from "react-native";
import { JListText, useJournalColors } from "./ui";

export function FieldHelp({ label, help }: { label: string; help: string }) {
  const [open, setOpen] = useState(false);
  const c = useJournalColors();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"About " + label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 34,
        }}
      >
        <JListText style={{ fontFamily: "Nunito_700Bold" }}>{label}</JListText>
        <JListText style={{ color: c.lavender }}>ⓘ</JListText>
      </Pressable>
      {open && (
        <JListText style={{ color: c.muted, fontSize: 13 }}>{help}</JListText>
      )}
    </View>
  );
}

// Measure after the keyboard animation. Android dialog windows can resize before
// or after the keyboard event depending on edge-to-edge mode.
export function KeyboardScroll(props: ScrollViewProps) {
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [overlap, setOverlap] = useState(0);
  const offset = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reveal = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (Platform.OS === "web") return;
      const keyboard = Keyboard.metrics();
      const field = TextInput.State.currentlyFocusedInput();
      if (!keyboard || !field || !scroll.current) return;
      scroll.current
        .getNativeScrollRef()
        ?.measureInWindow((_x, top, _w, height) => {
          setOverlap(Math.max(0, Math.ceil(top + height - keyboard.screenY)));
          field.measureInWindow((_fx, y, _fw, h) => {
            const bottom = Math.min(keyboard.screenY, top + height) - 12;
            const delta =
              y < top ? y - top - 8 : Math.min(y - top - 8, y + h - bottom);
            if (Math.abs(delta) > 1 && (y < top || y + h > bottom))
              scroll.current?.scrollTo({
                y: Math.max(0, offset.current + delta),
                animated: true,
              });
          });
        });
    }, 70);
  }, []);
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", reveal);
    const hide = Keyboard.addListener("keyboardDidHide", () => setOverlap(0));
    return () => {
      hide.remove();
      sub.remove();
      clearTimeout(timer.current);
    };
  }, [reveal]);
  return (
    <ScrollView
      {...props}
      ref={scroll}
      onTouchEnd={reveal}
      onLayout={reveal}
      onContentSizeChange={reveal}
      scrollEventThrottle={16}
      onScroll={(e) => {
        offset.current = e.nativeEvent.contentOffset.y;
      }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
    >
      {props.children}
      {overlap > 0 && <View style={{ height: overlap }} />}
    </ScrollView>
  );
}
