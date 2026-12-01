import { useEffect } from "react";
import { notificationService } from "../services/notifications";
import { clearWidgetSnapshot } from "../services/widgets";
export function useJournalRuntime() {
  useEffect(() => {
    void Promise.allSettled([
      notificationService.clear(),
      clearWidgetSnapshot(),
    ]);
  }, []);
}
