import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import Constants from "expo-constants";
import { router, useLocalSearchParams } from "expo-router";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { hasPro } from "../../src/core/engine";
import { authService } from "../../src/services/auth";
import { billingService } from "../../src/services/billing";
import { notificationService } from "../../src/services/notifications";
import {
  Button,
  Card,
  Chip,
  ErrorText,
  Field,
  Icon,
  Label,
  Screen,
  Section,
  styles,
  confirmAction,
  useTask,
} from "../../src/components/ui";
import { PreferenceToggle } from "../../src/components/PreferenceToggle";
import type { Preferences } from "../../src/core/types";
import { useTheme } from "../../src/theme/useTheme";
import { isLocalOnlyDevelopment } from "../../src/config/development";

export default function Profile() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const store = useDaywriteStore();
  const p = store.data.preferences;
  const pro = hasPro(store.entitlement);
  const t = useTheme();
  const task = useTask();
  const [email, setEmail] = useState("");
  const [name, setName] = useState(p.displayName);
  const [timezone, setTimezone] = useState(p.timezone);
  const [planning, setPlanning] = useState(p.planningTime);
  const [reminder, setReminder] = useState(p.reminderTime);
  const [quietStart, setQuietStart] = useState(p.quietHours.start);
  const [quietEnd, setQuietEnd] = useState(p.quietHours.end);
  const [permission, setPermission] = useState("Checking…");
  useEffect(() => {
    void authService
      .getSession()
      .then((s) => setEmail(s?.user.email ?? ""))
      .catch(() => {});
    void notificationService.permission().then(setPermission);
  }, [store.data.ownerId]);
  const update = (patch: Partial<Preferences>) =>
    void task.run(() => store.updatePreferences(patch), "Settings saved");
  const signOut = () =>
    task.run(async () => {
      const owner = store.data.ownerId;
      if (useDaywriteStore.getState().data.ownerId !== owner)
        throw new Error(
          "Your account changed. Please retry from the current account.",
        );
      await authService.signOut(owner);
      if (!(await authService.getOfflineAccount())) router.replace("/");
    });
  if (!section)
    return (
      <Screen title="Settings" subtitle="Make Daywrite feel like you.">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[
            ["account", "Account & membership"],
            ["daily", "Your daily rhythm"],
            ["appearance", "Appearance"],
            ["privacy", "Privacy & your data"],
          ].map(([id, label]) => (
            <Card key={id} style={{ width: "48%" }}>
              <Button
                label={label!}
                variant="ghost"
                onPress={() =>
                  router.push({
                    pathname: "/(tabs)/profile",
                    params: { section: id },
                  })
                }
              />
            </Card>
          ))}
        </View>
        <Button
          label="Companion preferences"
          variant="secondary"
          onPress={() => router.push("/companion-settings")}
        />
        <Button
          label="Integration checks"
          variant="ghost"
          onPress={() => router.push("/settings/testing")}
        />
      </Screen>
    );
  return (
    <Screen
      title={
        section === "account"
          ? "Account & membership"
          : section === "daily"
            ? "Your daily rhythm"
            : section === "appearance"
              ? "Appearance"
              : "Privacy & your data"
      }
    >
      <Button
        label="All settings"
        variant="ghost"
        onPress={() => router.replace("/(tabs)/profile")}
      />
      {(__DEV__ || process.env.EXPO_PUBLIC_SHOW_TEST_TOOLS === "true") && (
        <Button
          label="Integration checks"
          variant="secondary"
          onPress={() => router.push("/settings/testing")}
        />
      )}
      {section === "account" && (
        <>
          <Card>
            <View style={styles.row}>
              <View style={[styles.iconDisc, { backgroundColor: t.primary }]}>
                <Icon name="person-outline" color={t.onPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Label
                  style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 20 }}
                >
                  {p.displayName || "Your next chapter"}
                </Label>
                <Label muted style={{ fontSize: 12 }}>
                  {email || "Device-only space"} ·{" "}
                  {pro ? "Daywrite Pro" : "Daywrite Free"}
                </Label>
              </View>
            </View>
            {!email && !isLocalOnlyDevelopment() && (
              <Button
                label="Sign in or create an account"
                variant="secondary"
                onPress={() => router.push("/auth")}
              />
            )}
            {isLocalOnlyDevelopment() && (
              <Label muted>
                Local development · login and email flows disabled
              </Label>
            )}
          </Card>
          <Card style={{ backgroundColor: t.secondary, marginTop: 14 }}>
            <View style={styles.row}>
              <Icon name="sparkles-outline" color={t.strong} />
              <Label
                style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 19 }}
              >
                {pro
                  ? "A little more possibility"
                  : "Make room for more with Pro"}
              </Label>
            </View>
            <Label muted style={{ fontSize: 13 }}>
              Unlimited journeys, deeper insights, and colors that feel like
              you.
            </Label>
            <Button
              label={pro ? "Manage Daywrite Pro" : "Explore Daywrite Pro"}
              onPress={() => router.push("/subscription")}
            />
          </Card>
        </>
      )}
      {section === "daily" && (
        <>
          <Section title="Personalization" />
          <Card>
            <Field
              label="Display name"
              value={name}
              onChangeText={setName}
              maxLength={80}
            />
            <Field
              label="Timezone"
              value={timezone}
              onChangeText={setTimezone}
              autoCapitalize="none"
            />
            <Field
              label="Daily planning time (HH:MM)"
              value={planning}
              onChangeText={setPlanning}
            />
            <Field
              label="Preferred reminder time (HH:MM)"
              value={reminder}
              onChangeText={setReminder}
            />
            <Button
              label="Save personal preferences"
              variant="secondary"
              onPress={() =>
                update({
                  displayName: name,
                  timezone,
                  planningTime: planning,
                  reminderTime: reminder,
                })
              }
            />
            <Label style={{ marginTop: 10, fontFamily: "Nunito_700Bold" }}>
              Week starts on
            </Label>
            <View style={styles.wrap}>
              <Chip
                label="Monday"
                selected={p.weekStartsOn === 1}
                onPress={() => update({ weekStartsOn: 1 })}
              />
              <Chip
                label="Sunday"
                selected={p.weekStartsOn === 0}
                onPress={() => update({ weekStartsOn: 0 })}
              />
            </View>
            <Label style={{ marginTop: 10, fontFamily: "Nunito_700Bold" }}>
              Coaching style
            </Label>
            <View style={styles.wrap}>
              <Chip
                label="Gentle"
                selected={p.coachingStyle === "gentle"}
                onPress={() => update({ coachingStyle: "gentle" })}
              />
              <Chip
                label="Direct"
                selected={p.coachingStyle === "direct"}
                onPress={() => update({ coachingStyle: "direct" })}
              />
            </View>
            <PreferenceToggle
              label="Adaptive suggestions"
              detail="Use your recorded session patterns to suggest changes for you to review."
              value={p.personalization}
              onChange={(personalization) => update({ personalization })}
            />
          </Card>
        </>
      )}
      {section === "appearance" && (
        <>
          <Section title="Appearance" />
          <Card>
            <Label muted>App mode · Widgets always follow your device</Label>
            <View style={styles.wrap}>
              {(
                [
                  ["system", "System"],
                  ["light", "Light"],
                  ["dark", "Dark"],
                ] as const
              ).map(([appearance, label]) => (
                <Chip
                  key={appearance}
                  label={label!}
                  selected={
                    (p.appearance ??
                      (p.theme === "midnight" && pro ? "dark" : "system")) ===
                    appearance
                  }
                  onPress={() => update({ appearance })}
                />
              ))}
            </View>
            <View style={styles.wrap}>
              {(
                [
                  ["mint", "Cream & Mint"],
                  ["midnight", "Midnight Lavender"],
                  ["sunrise", "Warm Sunrise"],
                  ["sage", "Sage Garden"],
                  ["aurora", "Soft Aurora"],
                ] as const
              ).map(([theme, label]) => (
                <Chip
                  key={theme}
                  label={`${label}${theme !== "mint" && !pro ? " · Pro" : ""}`}
                  selected={p.theme === theme && (pro || theme === "mint")}
                  onPress={() =>
                    theme === "mint" || pro
                      ? update({
                          theme,
                          ...(theme === "midnight"
                            ? { appearance: "dark" as const }
                            : {}),
                        })
                      : router.push("/subscription")
                  }
                />
              ))}
            </View>
            <PreferenceToggle
              label="Reduced motion"
              detail="Keep transitions and celebrations gentle."
              value={p.reducedMotion}
              onChange={(reducedMotion) => update({ reducedMotion })}
            />
            <Label muted style={{ fontSize: 12 }}>
              Text follows your device font-size setting.
            </Label>
          </Card>
        </>
      )}
      {section === "daily" && (
        <>
          <Section title="Gentle reminders" />
          <Card>
            <Label muted style={{ fontSize: 12 }}>
              Permission: {permission}
            </Label>
            <PreferenceToggle
              label="Enable reminders"
              value={p.notifications}
              onChange={(enabled) => {
                void task.run(async () => {
                  if (enabled) {
                    const granted =
                      await notificationService.requestPermission();
                    setPermission(granted ? "granted" : "denied");
                    if (!granted)
                      throw new Error(
                        "Reminders are not enabled. You can change notification permissions in Android settings.",
                      );
                  }
                  await store.updatePreferences({ notifications: enabled });
                });
              }}
            />
            {(
              Object.keys(
                p.reminderCategories,
              ) as (keyof Preferences["reminderCategories"])[]
            ).map((category) => (
              <PreferenceToggle
                key={category}
                label={category[0]!.toUpperCase() + category.slice(1)}
                value={p.reminderCategories[category]}
                onChange={(v) =>
                  update({
                    reminderCategories: {
                      ...p.reminderCategories,
                      [category]: v,
                    },
                  })
                }
              />
            ))}
            <Field
              label="Quiet hours start (HH:MM)"
              value={quietStart}
              onChangeText={setQuietStart}
            />
            <Field
              label="Quiet hours end (HH:MM)"
              value={quietEnd}
              onChangeText={setQuietEnd}
            />
            <Button
              label="Save quiet hours"
              variant="secondary"
              onPress={() =>
                update({ quietHours: { start: quietStart, end: quietEnd } })
              }
            />
          </Card>
        </>
      )}
      {section === "privacy" && (
        <>
          <Section title="Your data, your choice" />
          <Card>
            <PreferenceToggle
              label="Anonymous product analytics"
              detail="Optional feature-use counts. Never your goals, prompts, notes, or account details."
              value={p.analyticsConsent}
              onChange={(analyticsConsent) => update({ analyticsConsent })}
            />
            <Label muted>{store.syncStatus}</Label>
            <Button
              label="Backups, import & sync"
              icon="cloud-outline"
              variant="secondary"
              onPress={() => router.push("/settings/data")}
            />
            <Button
              label="Android widgets"
              icon="grid-outline"
              variant="ghost"
              onPress={() => router.push("/settings/widgets")}
            />
          </Card>
        </>
      )}
      {section === "account" && (
        <>
          {store.data.journeys.filter((j) => j.status === "active").length >
            4 &&
            !pro && (
              <>
                <Section title="Choose your four editable journeys" />
                <Label muted>
                  All journeys and progress stay yours. Choose up to four active
                  journeys for Free editing. You can archive any journey.
                </Label>
                <View style={styles.wrap}>
                  {store.data.journeys
                    .filter((j) => j.status === "active")
                    .map((j) => (
                      <Chip
                        key={j.id}
                        label={j.title}
                        selected={p.freeEditableJourneyIds.includes(j.id)}
                        onPress={() =>
                          update({
                            freeEditableJourneyIds:
                              p.freeEditableJourneyIds.includes(j.id)
                                ? p.freeEditableJourneyIds.filter(
                                    (id) => id !== j.id,
                                  )
                                : [...p.freeEditableJourneyIds, j.id],
                          })
                        }
                      />
                    ))}
                </View>
              </>
            )}
          {email && (
            <>
              <Section title="Account" />
              <Card>
                <Label>{email}</Label>
                <Button
                  label="Google account sign-in"
                  variant="secondary"
                  onPress={() => router.push("/auth")}
                />
                <Button
                  label="Restore purchases"
                  variant="ghost"
                  onPress={() =>
                    task.run(async () => {
                      const e = await billingService.restore();
                      store.setEntitlement(
                        {
                          pro: e.isPro,
                          expiresAt: e.expiresAt,
                          verifiedAt: e.verifiedAt,
                          source: e.source === "server" ? "server" : "none",
                        },
                        e.ownerId,
                      );
                    })
                  }
                />
                <Button
                  label="Sign out"
                  variant="ghost"
                  onPress={() =>
                    confirmAction(
                      "Sign out of Daywrite?",
                      "Your signed-in account data stays on this device in its private account space.",
                      () => {
                        void signOut();
                      },
                    )
                  }
                />
                <Button
                  label="Delete account permanently"
                  variant="danger"
                  onPress={() => router.push("/settings/delete-account")}
                />
              </Card>
            </>
          )}
        </>
      )}
      {section === "privacy" && (
        <>
          <Section title="Made for meaningful progress" />
          <Card>
            {(
              [
                ["Privacy policy", "https://formabit.in/privacy"],
                ["Terms of service", "https://formabit.in/terms"],
                ["Support", "https://formabit.in/support"],
                ["Email us", "mailto:hello@formabit.in"],
              ] as const
            ).map(([label, url]) => (
              <Button
                key={label}
                label={label!}
                variant="ghost"
                onPress={() => Linking.openURL(url)}
              />
            ))}
            <Button
              label="Open-source licenses"
              variant="ghost"
              onPress={() => router.push("/settings/licenses")}
            />
            <Label muted style={{ textAlign: "center", fontSize: 12 }}>
              Daywrite {Constants.expoConfig?.version ?? ""} · One Day Closer
            </Label>
          </Card>
        </>
      )}
      <ErrorText message={task.error} />
    </Screen>
  );
}
