import { useColorScheme } from "react-native";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { themes } from "./tokens";
import { hasPro } from "../core/engine";

export function useTheme() {
  const theme = useDaywriteStore((s) => s.data.preferences.theme);
  const entitlement = useDaywriteStore((s) => s.entitlement);
  const mode = useDaywriteStore((s) => s.data.preferences.appearance);
  const system = useColorScheme();
  const selected =
    ["mint", "sage", "midnight"].includes(theme) || hasPro(entitlement)
      ? theme
      : "mint";
  const dark =
    mode === "dark" ||
    (mode !== "light" &&
      ((mode == null && selected === "midnight") || system === "dark"));
  if (!dark) return themes[selected === "midnight" ? "mint" : selected];
  if (selected === "midnight") return themes.midnight;
  return {
    ...themes.midnight,
    primary: themes[selected].primary,
    onPrimary: themes[selected].onPrimary,
  };
}
