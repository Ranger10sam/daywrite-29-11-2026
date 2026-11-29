import { Switch, View } from "react-native";
import { Label, styles } from "./ui";
import { useTheme } from "../theme/useTheme";
export function PreferenceToggle({
  label,
  detail,
  value,
  onChange,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        styles.row,
        { paddingVertical: 11, justifyContent: "space-between" },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Label style={{ fontFamily: "Nunito_700Bold" }}>{label}</Label>
        {detail && (
          <Label muted style={{ fontSize: 12 }}>
            {detail}
          </Label>
        )}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: t.border, true: t.primary }}
        thumbColor={value ? t.strong : t.surface}
      />
    </View>
  );
}
