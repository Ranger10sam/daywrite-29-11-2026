import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { billingService } from "../src/services/billing";
import type {
  SubscriptionOffer,
  VerifiedEntitlement,
} from "../src/services/billing";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
import { hasPro } from "../src/core/engine";
import {
  Button,
  Card,
  Chip,
  ErrorText,
  Icon,
  Label,
  Screen,
  Section,
  Title,
  useTask,
} from "../src/components/ui";
import { useTheme } from "../src/theme/useTheme";

export default function Subscription() {
  const store = useDaywriteStore();
  const t = useTheme();
  const task = useTask();
  const [offers, setOffers] = useState<SubscriptionOffer[]>([]);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const load = () =>
    task.run(async () => {
      const result = await billingService.getOffers();
      setOffers(result);
      setSelected(
        result.find((o) => o.period === "yearly")?.id ?? result[0]?.id ?? "",
      );
    });
  useEffect(() => {
    void load(); /* Offer load happens only on entering the paywall. */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const apply = (e: VerifiedEntitlement) => {
    if (!e.ownerId) {
      setMessage("Sign in to verify subscription access.");
      return;
    }
    if (e.ownerId !== useDaywriteStore.getState().data.ownerId)
      throw new Error(
        "Your account changed. Please refresh subscription access.",
      );
    store.setEntitlement(
      {
        pro: e.isPro,
        expiresAt: e.expiresAt,
        verifiedAt: e.verifiedAt,
        source: e.source === "server" ? "server" : "none",
      },
      e.ownerId,
    );
    setMessage(
      e.isPro
        ? "Your Pro access is verified. Make yourself at home."
        : "No active Google Play subscription is verified yet. If payment is pending, wait for approval. If payment completed, use Restore purchases or refresh access; do not purchase again.",
    );
  };
  const offer = offers.find((o) => o.id === selected);
  return (
    <Screen back>
      <Chip label="DAYWRITE PRO" icon="sparkles-outline" selected />
      <Title>A little more room to grow.</Title>
      <Label muted>
        For your many goals, your changing seasons, and the way you like to make
        progress.
      </Label>
      <Card style={{ backgroundColor: t.secondary, marginVertical: 20 }}>
        {[
          "Unlimited active journeys",
          "Deeper progress and session insights",
          "More room for adaptive planning",
          "Exclusive themes and compact widget",
          "All your progress, always yours",
        ].map((feature) => (
          <Label key={feature} style={{ fontFamily: "Nunito_700Bold" }}>
            ✓ {feature}
          </Label>
        ))}
      </Card>
      {hasPro(store.entitlement) ? (
        <>
          <Icon name="checkmark-circle-outline" color={t.strong} size={40} />
          <Title small>You’re one day closer, with Pro.</Title>
          <Label muted>
            Verified through{" "}
            {store.entitlement.expiresAt?.slice(0, 10) ?? "your account"}.
          </Label>
        </>
      ) : (
        <>
          <Section title="Choose your rhythm" />
          {offers.map((o) => (
            <Card
              key={o.id}
              onPress={() => setSelected(o.id)}
              style={{
                marginBottom: 12,
                borderWidth: selected === o.id ? 2 : 1,
                borderColor: selected === o.id ? t.strong : t.border,
              }}
            >
              <Label
                style={{ fontSize: 21, fontFamily: "Nunito_800ExtraBold" }}
              >
                {o.period === "yearly" ? "Yearly" : "Monthly"} · {o.price}
              </Label>
              <Label muted>
                {o.trialDescription ??
                  `Renews ${o.period === "yearly" ? "every year" : "every month"} until cancelled.`}
              </Label>
            </Card>
          ))}
          {!offers.length && (
            <Card>
              <Label>
                Google Play offers are not available in this environment.
              </Label>
              <Label muted style={{ fontSize: 13 }}>
                Monthly and yearly prices, regional offers, and any eligible
                trial are shown only when returned by the store.
              </Label>
            </Card>
          )}
          <Button
            label={offer ? `Continue · ${offer.price}` : "Purchase unavailable"}
            disabled={!offer}
            loading={task.busy}
            onPress={() =>
              task.run(async () =>
                apply(await billingService.purchase(selected)),
              )
            }
          />
        </>
      )}
      <ErrorText message={task.error} />
      {message && (
        <Card>
          <Label>{message}</Label>
        </Card>
      )}
      <Button
        label="Refresh access"
        variant="secondary"
        onPress={() =>
          task.run(async () => apply(await billingService.refreshEntitlement()))
        }
      />
      <Button
        label="Restore purchases"
        variant="ghost"
        onPress={() =>
          task.run(async () => apply(await billingService.restore()))
        }
      />
      <Button
        label="Manage or cancel subscription"
        variant="ghost"
        onPress={() => billingService.manageSubscription()}
      />
      <Button label="Refresh store offers" variant="ghost" onPress={load} />
      <Label muted style={{ fontSize: 12, marginTop: 16 }}>
        Payment is charged through Google Play. Subscriptions renew at the
        displayed price and interval until cancelled. Any trial and renewal
        terms appear in the applicable store offer and purchase confirmation.
        Cancel in Google Play’s subscriptions settings. Your saved progress
        remains available after cancellation.
      </Label>
      <Button
        label="Terms of service"
        variant="ghost"
        onPress={() => Linking.openURL("https://formabit.in/terms")}
      />
      <Button
        label="Privacy policy"
        variant="ghost"
        onPress={() => Linking.openURL("https://formabit.in/privacy")}
      />
    </Screen>
  );
}
