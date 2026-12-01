import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { syncSpaceReminders } from "./spaceReminders";
import { clearWidgetSnapshot } from "../services/widgets";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { billingService } from "../services/billing";
import { useJournal } from "./store";
import { automaticSummaryDates, recapsEnabled } from "./daily";
import {
  automaticRetryWait,
  canAutoSummarize,
  generateDailySummary,
  resetSummaryFailures,
} from "./summaries";
import { useJournalToday } from "./dates";
export function useJournalRuntime() {
  const ready = useDaywriteStore((state) => state.ready);
  const owner = useDaywriteStore((state) => state.data.ownerId);
  const timezone = useDaywriteStore((state) => state.data.preferences.timezone);
  const consent = useDaywriteStore(
    (state) => state.data.preferences.journalSummaryConsent,
  );
  const today = useJournalToday(timezone);
  const journal = useJournal();
  const [retryTick, setRetryTick] = useState(0);
  useEffect(() => {
    if (ready) void useJournal.getState().load(owner);
  }, [ready, owner]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const refresh = async () => {
      const entitlement = await billingService.refreshEntitlement();
      if (active)
        useDaywriteStore.getState().setEntitlement(
          {
            pro: entitlement.isPro,
            expiresAt: entitlement.expiresAt,
            source: entitlement.source === "server" ? "server" : "none",
            verifiedAt: entitlement.verifiedAt,
          },
          entitlement.ownerId,
        );
    };
    void refresh();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh();
        resetSummaryFailures();
        useJournal.setState({ summaryError: "" });
        setRetryTick((tick) => tick + 1);
      }
    });
    return () => {
      active = false;
      listener.remove();
    };
  }, [ready, owner]);
  useEffect(() => {
    if (
      !ready ||
      !recapsEnabled(consent) ||
      journal.owner !== owner ||
      journal.summarizing ||
      AppState.currentState !== "active"
    )
      return;
    const dates = automaticSummaryDates(
      journal.entries,
      journal.summaries,
      today,
    );
    if (!dates.length) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void canAutoSummarize(owner).then((available) => {
      if (cancelled || !available) return;
      let wait: number | null = null;
      for (const date of dates) {
        const delay = automaticRetryWait(owner, date);
        if (delay === 0) {
          void generateDailySummary(owner, date, true).then((ok) => {
            if (!ok) setRetryTick((tick) => tick + 1);
          });
          return;
        }
        if (delay !== null)
          wait = wait === null ? delay : Math.min(wait, delay);
      }
      if (wait !== null)
        timer = setTimeout(() => setRetryTick((tick) => tick + 1), wait + 50);
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    ready,
    owner,
    consent,
    today,
    retryTick,
    journal.owner,
    journal.entries,
    journal.summaries,
    journal.summarizing,
  ]);
  useEffect(() => {
    if (!ready) return;
    void syncSpaceReminders(
      journal.owner === owner ? journal.entries : [],
      owner,
      today,
    )
      .then(() => useJournal.setState({ reminderError: "" }))
      .catch(() =>
        useJournal.setState({
          reminderError:
            "Device reminders could not be updated. Open the app again to retry.",
        }),
      );
  }, [ready, owner, today, journal.owner, journal.entries, retryTick]);
  useEffect(() => {
    void Promise.allSettled([clearWidgetSnapshot()]);
  }, []);
}
