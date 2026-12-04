import { deliveryTestWeek } from "./deliveryTestWeek";
import { hasPro } from "../core/engine";
import { NotificationSettings } from "./NotificationSettings";
import { JournalToggle } from "./JournalToggle";
import { showPricing } from "./Pricing";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { z } from "zod";
import { useToast } from "../components/Toast";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { invokeAuthenticated } from "../services/api";
import { notificationService } from "../services/notifications";
import { billingService, type VerifiedEntitlement } from "../services/billing";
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
  const pro = useDaywriteStore((state) => hasPro(state.entitlement));
  const today = useJournalToday(preferences.timezone);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [recap, setRecap] = useState<boolean | null>(null);
  const [push, setPush] = useState<boolean | null>(null);
  const [upgrades,setUpgrades] = useState<boolean|null>(null);
  const [sampleDate, setSampleDate] = useState("");
  const sample = sampleDate ? deliveryTestWeek(sampleDate) : null;
  const diagnostics = process.env.EXPO_PUBLIC_SHOW_TEST_TOOLS === "true";
  useEffect(() => {
    let active = true;
    if (Platform.OS === "android")
      void (async () => {
        if ((await notificationService.permission()) !== "granted") {
          if (active) setPush(false);
          return;
        }
        const n = await import("expo-notifications");
        const { data: token } = await n.getDevicePushTokenAsync();
        const result = await invokeAuthenticated(
          "journal-delivery",
          { action: "status", token },
          z.object({ enabled: z.boolean() }),
          owner,
        );
        if (active) setPush(result.enabled);
      })().catch(() => {
        if (active)
          toast("Could not read this device’s notification settings.", "error");
      });
    void readJournalProfile(owner)
      .then((profile) => {
        if (active) {setRecap(profile?.recap_email ?? false);setUpgrades(profile?.upgrade_reminders ?? false);}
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
    setPush(enabled);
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
        <JListText style={{ flex: 1 }}>{!pro && recap ? "Daily recap email · paused until Pro resumes" : "Email my daily AI reflection · Pro"}</JListText>
        <JournalToggle
          accessibilityLabel="Email my daily AI reflection"
          value={!!recap}
          disabled={busy || (pro && recap === null)}
          onValueChange={(enabled) =>
            enabled && !pro ? showPricing() : void run(async () => {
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <JListText>Cloud notifications</JListText>
              <JListText style={{ fontSize: 13 }}>
                Notify this device when a recap is ready.
              </JListText>
            </View>
            <JournalToggle
              accessibilityLabel="Cloud notifications"
              disabled={busy || push === null}
              value={push ?? false}
              onValueChange={(v) => void run(() => setCloudPush(v))}
            />
          </View>
          {!pro && <View style={{flexDirection:"row",alignItems:"center",gap:12}}>
            <View style={{flex:1}}><JListText>Daily Pro reminder</JListText>
              <JListText style={{fontSize:13}}>One reminder around 6 pm in your journal timezone. Requires cloud notifications.</JListText></View>
            <JournalToggle accessibilityLabel="Daily Pro reminder" value={!!upgrades} disabled={busy || upgrades===null || (!upgrades && !push)}
              onValueChange={enabled=>void run(async()=>{
                if(!await saveJournalProfile(owner,{upgrade_reminders:enabled,timezone:preferences.timezone}))throw new Error("Sign in to change reminders.");
                setUpgrades(enabled);
              })}/>
          </View>}
        </>
      )}
      {Platform.OS === "android" && <NotificationSettings />}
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
                  useJournal.getState().habitRecords,
                  owner,
                  useDaywriteStore.getState().entitlement,
                );
                if (!(await updateWidgetSnapshot(snapshot)))
                  throw new Error(
                    "The Android widget module is unavailable in this build.",
                  );
                toast("Widget refreshed. Check your Android home screen.");
              })
            }
          />
          <JListText>Generate a test week adds sample data to your signed-in journal.</JListText>
          <JAction secondary label="Generate a test week" disabled={busy} onPress={() => void run(async()=>{
            await delivery({action:"seed-week",localDate:today,timezone:preferences.timezone});
            if(!await restoreJournalBackup(owner))throw new Error("Sample saved. Sync your journal to see it here.");
            setSampleDate(today); toast("Your sample week is saved and synced.");
          })} />
          {sample && <>
            <JListText style={s.heading}>Sample week · {sample.days[0]!.date} – {sample.days[6]!.date}</JListText>
            <JListText>These seven sample moments and two archived habits are saved to your account. Test reviews include the other synced moments and habits from this week.</JListText>
            {sample.days.map(day => <JListText key={day.date}>{day.date} · {day.moods[0]} · {day.notes[0]}</JListText>)}
            {sample.habits.map(h => <JListText key={h.id}>{h.title} · {h.done.length} of {h.planned.length} completed</JListText>)}
            <JAction secondary label="Send test weekly review email" disabled={busy}
              onPress={() => void run(async () => {
                await delivery({action:"test-weekly-email",localDate:sampleDate,timezone:preferences.timezone});
                toast("Brevo accepted your weekly test review.");
              })} />
            <JAction secondary label="Send test daily recap email · Pro" disabled={busy}
              onPress={() => !pro ? showPricing() : void run(async () => {
                await delivery({action:"test-email",localDate:sampleDate,timezone:preferences.timezone});
                toast("Brevo accepted your daily test recap.");
              })} />
            <JAction secondary label="Send test daily notification now" disabled={busy || !push}
              onPress={() => void run(async () => {
                await delivery({action:"test-push",localDate:sampleDate,timezone:preferences.timezone});
                toast("Firebase accepted your test daily reminder.");
              })} />
            {!push && <JListText>Enable cloud notifications on Android to test delivery.</JListText>}
          </>}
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
      <JListText style={s.heading}>Google Play subscription</JListText>
      <JListText>
        {pro ? "Daywrite Pro is active." : "You’re on the free plan."}
      </JListText>
      <JAction
        label={pro ? "Manage subscription" : "Explore Daywrite Pro"}
        onPress={showPricing}
      />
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
      </View>
    </View>
  );
}
