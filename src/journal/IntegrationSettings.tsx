import { useEffect, useState } from "react";
import { Platform, Switch, View } from "react-native";
import { z } from "zod";
import { useToast } from "../components/Toast";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { invokeAuthenticated } from "../services/api";
import { notificationService } from "../services/notifications";
import {
  billingService,
  type SubscriptionOffer,
  type VerifiedEntitlement,
} from "../services/billing";
import { buildJournalWidget, updateWidgetSnapshot } from "../services/widgets";
import { readJournalProfile, saveJournalProfile } from "./cloud";
import { useJournalToday } from "./dates";
import { restoreJournalBackup } from "./runtime";
import { useJournal } from "./store";
import { JAction, JListText, journalStyles as s } from "./ui";

export function IntegrationSettings() {
  const { ownerId: owner, preferences } = useDaywriteStore(
    (state) => state.data,
  );
  const pro = useDaywriteStore((state) => state.entitlement.pro);
  const today = useJournalToday(preferences.timezone);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [offers, setOffers] = useState<SubscriptionOffer[]>([]);
  const [recap, setRecap] = useState<boolean | null>(null);
  const diagnostics = process.env.EXPO_PUBLIC_SHOW_TEST_TOOLS === "true";
  useEffect(() => {
    let active = true;
    void readJournalProfile(owner)
      .then((profile) => {
        if (active) setRecap(profile?.recap_email ?? false);
      })
      .catch(() => {
        if (active) toast("Could not read cloud settings.", "error");
      });
    return () => {
      active = false;
    };
  }, [owner, toast]);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "The service could not finish. Try again.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };
  const applyEntitlement = (result: VerifiedEntitlement) => {
    useDaywriteStore.getState().setEntitlement(
      {
        pro: result.isPro,
        expiresAt: result.expiresAt,
        verifiedAt: result.verifiedAt,
        source: result.source === "server" ? "server" : "none",
      },
      result.ownerId,
    );
    toast(
      result.isPro
        ? "Google Play verified Daywrite Pro."
        : "No active Daywrite Pro subscription found.",
    );
  };
  const delivery = (body: object) =>
    invokeAuthenticated(
      "journal-delivery",
      body,
      z.object({ ok: z.literal(true) }),
      owner,
    );
  const setCloudPush = async (enabled: boolean) => {
    if (Platform.OS !== "android")
      throw new Error("Cloud notifications are available in the Android app.");
    if (enabled && !(await notificationService.requestPermission()))
      throw new Error("Allow Daywrite notifications in Android settings.");
    const n = await import("expo-notifications");
    const { data } = await n.getDevicePushTokenAsync();
    if (typeof data !== "string")
      throw new Error("Firebase registration is unavailable.");
    await delivery({
      action: enabled ? "register" : "unregister",
      token: data,
    });
    toast(
      enabled
        ? "Cloud notifications enabled on this device."
        : "Cloud notifications turned off on this device.",
    );
  };
  return (
    <View style={{ gap: 16 }}>
      <JListText style={s.heading}>Cloud backup</JListText>
      <JListText>
        Your mood logs, habits and check-ins are backed up when you’re signed
        in. Optional recap emails use synced journal text.
      </JListText>
      <JAction
        disabled={busy}
        secondary
        label="Sync journal & habits"
        onPress={() =>
          void run(async () => {
            if (!(await restoreJournalBackup(owner)))
              throw new Error("Sign in to back up your journal and habits.");
            toast("Journal and habits are up to date.");
          })
        }
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <JListText style={{ flex: 1 }}>Email my daily AI reflection</JListText>
        <Switch
          accessibilityLabel="Email my daily AI reflection"
          value={recap ?? false}
          disabled={busy || recap === null}
          onValueChange={(enabled) =>
            void run(async () => {
              if (
                !(await saveJournalProfile(owner, {
                  recap_email: enabled,
                  timezone: preferences.timezone,
                }))
              )
                throw new Error("Sign in to change recap email settings.");
              setRecap(enabled);
              toast(
                enabled
                  ? "Daily recap email enabled."
                  : "Daily recap email turned off.",
              );
            })
          }
        />
      </View>
      {Platform.OS === "android" && (
        <>
          <JListText style={s.heading}>Cloud notifications</JListText>
          <JListText>
            Receive an Android notification when your emailed reflection is
            ready.
          </JListText>
          <View style={s.pair}>
            <View style={s.half}>
              <JAction
                disabled={busy}
                label="Enable on this device"
                onPress={() => void run(() => setCloudPush(true))}
              />
            </View>
            <View style={s.half}>
              <JAction
                disabled={busy}
                secondary
                label="Turn off on this device"
                onPress={() => void run(() => setCloudPush(false))}
              />
            </View>
          </View>
        </>
      )}
      <JListText style={s.heading}>Google Play subscription</JListText>
      <JListText>
        {pro ? "Daywrite Pro is active." : "You’re on the free plan."}
      </JListText>
      <JAction
        disabled={busy}
        label="Show subscription options"
        onPress={() =>
          void run(async () => {
            const next = await billingService.getOffers();
            setOffers(next);
            if (!next.length)
              toast(
                "Google Play returned no available plans for this install.",
                "error",
              );
          })
        }
      />
      {offers.map((offer) => (
        <View key={offer.id} style={{ gap: 6 }}>
          <JAction
            disabled={busy}
            label={`Subscribe · ${offer.price} ${offer.period}`}
            onPress={() =>
              void run(async () =>
                applyEntitlement(await billingService.purchase(offer.id)),
              )
            }
          />
          {!!offer.trialDescription && (
            <JListText>{offer.trialDescription}</JListText>
          )}
        </View>
      ))}
      <View style={s.pair}>
        <View style={s.half}>
          <JAction
            disabled={busy}
            secondary
            label="Restore purchases"
            onPress={() =>
              void run(async () =>
                applyEntitlement(await billingService.restore()),
              )
            }
          />
        </View>
        <View style={s.half}>
          <JAction
            disabled={busy}
            secondary
            label="Manage in Google Play"
            onPress={() => void run(() => billingService.manageSubscription())}
          />
        </View>
      </View>
      {diagnostics && (
        <>
          <JListText style={s.heading}>Integration tests</JListText>
          <JAction
            disabled={busy}
            secondary
            label="Refresh Android widget"
            onPress={() =>
              void run(async () => {
                const snapshot = buildJournalWidget(
                  today,
                  preferences.timezone,
                  useJournal
                    .getState()
                    .entries.filter((entry) => entry.ownerId === owner),
                );
                if (!(await updateWidgetSnapshot(snapshot)))
                  throw new Error(
                    "The Android widget module is unavailable in this build.",
                  );
                toast("Widget refreshed. Check your Android home screen.");
              })
            }
          />
          <JAction
            disabled={busy}
            secondary
            label="Test cloud notification"
            onPress={() =>
              void run(async () => {
                await delivery({ action: "test-push" });
                toast(
                  "Firebase accepted the test. Check your notification shade.",
                );
              })
            }
          />
          <JAction
            disabled={busy}
            secondary
            label="Test AI recap email"
            onPress={() =>
              void run(async () => {
                await delivery({ action: "test-email" });
                toast(
                  "Brevo accepted the sample recap. Check your account inbox.",
                );
              })
            }
          />
          <JAction
            disabled={busy}
            secondary
            label="Check Play plans and entitlement"
            onPress={() =>
              void run(async () => {
                const [plans, entitlement] = await Promise.all([
                  billingService.getOffers(),
                  billingService.refreshEntitlement(),
                ]);
                toast(
                  `${plans.length} Play plans found. Entitlement: ${entitlement.isPro ? "Pro" : entitlement.source === "server" ? "Free" : "unavailable"}.`,
                );
              })
            }
          />
        </>
      )}
    </View>
  );
}
