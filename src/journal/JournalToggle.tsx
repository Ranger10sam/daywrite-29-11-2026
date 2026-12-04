import { Pressable, View } from "react-native";
import { useJournalColors } from "./ui";
export function JournalToggle({
  accessibilityLabel,
  value,
  disabled,
  onValueChange,
}: {
  accessibilityLabel: string;
  value: boolean;
  disabled: boolean;
  onValueChange: (enabled: boolean) => void;
}) {
  const c = useJournalColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{
        minHeight: 44,
        justifyContent: "center",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <View
        style={{
          width: 48,
          height: 28,
          borderRadius: 16,
          padding: 3,
          backgroundColor: value ? c.lavender : c.line,
          alignItems: value ? "flex-end" : "flex-start",
        }}
      >
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 12,
            backgroundColor: c.surface,
          }}
        />
      </View>
    </Pressable>
  );
}
