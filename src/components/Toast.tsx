import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme/useTheme";

type Notify = (message: string, tone?: "success" | "error") => void;
const ToastContext = createContext<Notify>(() => undefined);
export const useToast = () => useContext(ToastContext);

type ToastState = { message: string; tone: "success" | "error" } | undefined;
const ToastStateContext = createContext<ToastState>(undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "error";
  }>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const notify = useCallback<Notify>((message, tone = "success") => {
    clearTimeout(timer.current);
    setToast({ message, tone });
    timer.current = setTimeout(
      () => setToast(undefined),
      tone === "error" ? 5500 : 3000,
    );
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      <ToastStateContext.Provider value={toast}>
        {children}
        <ToastViewport />
      </ToastStateContext.Provider>
    </ToastContext.Provider>
  );
}

export function ToastViewport() {
  const toast = useContext(ToastStateContext);
  const { top } = useSafeAreaInsets();
  const t = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: top + 8,
        left: 16,
        right: 16,
        zIndex: 100,
        alignItems: "center",
      }}
    >
      <Text
        accessibilityLiveRegion="polite"
        style={
          toast
            ? {
                padding: 12,
                maxWidth: 480,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: toast.tone === "error" ? t.error : t.strong,
                backgroundColor: t.surface,
                color: toast.tone === "error" ? t.error : t.text,
                fontFamily: "Nunito_700Bold",
              }
            : undefined
        }
      >
        {toast?.message}
      </Text>
    </View>
  );
}
