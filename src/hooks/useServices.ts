import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { z } from "zod";
import * as Linking from "expo-linking";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { invokeAuthenticated } from "../services/api";
import { authService } from "../services/auth";
import { billingService } from "../services/billing";
import { analyticsService } from "../services/analytics";
import { notificationService } from "../services/notifications";
import {
  buildWidgetSnapshot,
  clearWidgetSnapshot,
  updateWidgetSnapshot,
} from "../services/widgets";
import { synchronizeData } from "../services/storage/sync";
import { localDate } from "../core/schedule";

export async function syncNow() {
  const store = useDaywriteStore.getState();
  if (!store.ready || !(await authService.getSession())) return;
  const input = store.data;
  useDaywriteStore.setState({ syncStatus: "Syncing" });
  const result = await synchronizeData(input, (request) =>
    invokeAuthenticated("sync", request, z.unknown(), input.ownerId),
  );
  await useDaywriteStore
    .getState()
    .replaceSyncedData(result.data, result.status, input.updatedAt);
}
export function useServices() {
  const { data, ready, entitlement } = useDaywriteStore();
  const observed = useRef<typeof data | null>(null);
  const syncing = useRef(false);
  const owner = data.ownerId;
  const pending = data.outbox
    .filter((o) => o.status === "pending")
    .map((o) => o.id)
    .join("|");
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void billingService.refreshEntitlement().then((e) => {
      if (live)
        useDaywriteStore.getState().setEntitlement(
          {
            pro: e.isPro,
            expiresAt: e.expiresAt,
            source: e.source === "server" ? "server" : "none",
            verifiedAt: e.verifiedAt,
          },
          e.ownerId,
        );
    });
    return () => {
      live = false;
    };
  }, [ready, owner]);
  useEffect(() => {
    if (!ready) return;
    void analyticsService
      .setConsent(data.preferences.analyticsConsent)
      .catch(() => {});
  }, [ready, data.preferences.analyticsConsent]);
  useEffect(() => {
    if (!ready) return;
    const prior = observed.current;
    observed.current = data;
    if (!prior || prior.ownerId !== data.ownerId) return;
    if (!prior.preferences.onboarded && data.preferences.onboarded)
      analyticsService.capture("onboarding_completed");
    const previousJourneys = new Map(prior.journeys.map((j) => [j.id, j]));
    for (const journey of data.journeys) {
      const old = previousJourneys.get(journey.id);
      if (!old)
        analyticsService.capture("journey_created", {
          category: journey.category,
          source: "manual",
        });
      if (old) {
        const completed = journey.milestones.filter(
          (m) =>
            m.completed &&
            !old.milestones.find((x) => x.id === m.id)?.completed,
        ).length;
        if (completed)
          analyticsService.capture("milestone_completed", { count: completed });
      }
    }
    const previousMissions = new Map(prior.missions.map((m) => [m.id, m]));
    for (const mission of data.missions) {
      const old = previousMissions.get(mission.id);
      if (!old) continue;
      if (mission.status === "completed" && old.status !== "completed")
        analyticsService.capture("mission_completed", {
          minutes: mission.actualMinutes,
        });
      if (mission.status === "skipped" && old.status !== "skipped")
        analyticsService.capture("mission_skipped");
      if (mission.date !== old.date)
        analyticsService.capture("mission_rescheduled");
    }
    const priorRevisions = new Set(prior.revisions.map((r) => r.id));
    for (const revision of data.revisions)
      if (
        !priorRevisions.has(revision.id) &&
        ["extend", "gradual", "lighter", "rebuild", "pause"].includes(
          revision.kind,
        )
      )
        analyticsService.capture("rescue_plan_accepted");
  }, [ready, data]);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const timer = setTimeout(() => {
      if (!live) return;
      void notificationService
        .synchronize(
          data.journeys,
          data.missions,
          data.preferences,
          data.companion,
        )
        .catch(() => {});
      void updateWidgetSnapshot(
        buildWidgetSnapshot(
          data.journeys,
          data.missions,
          entitlement,
          data.preferences.timezone,
          data.preferences.widgetJourneyId ?? undefined,
          data.companion,
        ),
      ).catch(() => {});
    }, 450);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ready, data, entitlement]);
  useEffect(() => {
    void clearWidgetSnapshot().catch(() => {});
    void notificationService.clear().catch(() => {});
  }, [owner]);
  useEffect(() => {
    if (!ready) return;
    let day = localDate(
      new Date(),
      useDaywriteStore.getState().data.preferences.timezone,
    );
    const timer = setInterval(() => {
      const current = useDaywriteStore.getState();
      const next = localDate(new Date(), current.data.preferences.timezone);
      if (next !== day) {
        day = next;
        void current.refresh().catch(() => {});
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [ready, owner]);
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let live = true;
    void notificationService
      .subscribeToOpen((url) => {
        void Linking.openURL(url);
      })
      .then((stop) => {
        if (live) cleanup = stop;
        else stop();
      })
      .catch(() => {});
    return () => {
      live = false;
      cleanup?.();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const run = async () => {
      if (!active || syncing.current) return;
      syncing.current = true;
      try {
        await syncNow();
      } catch {
        if (active)
          useDaywriteStore.setState({ syncStatus: "Sync needs attention" });
      } finally {
        syncing.current = false;
      }
    };
    const delay = setTimeout(() => void run(), 1500);
    const timer = setInterval(() => void run(), 30000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void run();
        void billingService.refreshEntitlement().then((e) => {
          if (active)
            useDaywriteStore.getState().setEntitlement(
              {
                pro: e.isPro,
                expiresAt: e.expiresAt,
                source: e.source === "server" ? "server" : "none",
                verifiedAt: e.verifiedAt,
              },
              e.ownerId,
            );
        });
      }
    });
    return () => {
      active = false;
      clearTimeout(delay);
      clearInterval(timer);
      listener.remove();
    };
  }, [ready, owner, pending]);
}
