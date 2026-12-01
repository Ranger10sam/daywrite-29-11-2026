import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { localDate } from "../core/schedule";

export function useJournalToday(timezone: string) {
  const [today, setToday] = useState(() => localDate(new Date(), timezone));
  useEffect(() => {
    const refresh = () => setToday(localDate(new Date(), timezone));
    refresh();
    const timer = setInterval(refresh, 15000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [timezone]);
  return today;
}
