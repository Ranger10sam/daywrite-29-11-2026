import { useDaywriteStore } from "../store/useDaywriteStore";
import { themes } from "./tokens";
import { hasPro } from "../core/engine";

export function useTheme() {
  const theme = useDaywriteStore((s) => s.data.preferences.theme);
  const entitlement = useDaywriteStore((s) => s.entitlement);
  return (
    themes[theme === "mint" || hasPro(entitlement) ? theme : "mint"] ??
    themes.mint
  );
}
