import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { create } from "zustand";
import { useToast } from "../components/Toast";
import { hasPro } from "../core/engine";
import { billingService, type SubscriptionOffer } from "../services/billing";
import { authService } from "../services/auth";
import { useDaywriteStore } from "../store/useDaywriteStore";
import { HabitChoice } from "./HabitFields";
import {
  JournalModal,
  JAction,
  JListText,
  useJournalColors,
  journalStyles as s,
} from "./ui";
const usePricing = create<{ owner: string | null }>(() => ({ owner: null }));
export function showPricing() {
  usePricing.setState({ owner: useDaywriteStore.getState().data.ownerId });
}
export function ProBanner() {
  const pro = useDaywriteStore((state) => hasPro(state.entitlement));
  if (pro) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={showPricing}
      style={{
        backgroundColor: "#E8DEEF",
        padding: 16,
        borderRadius: 20,
        gap: 4,
      }}
    >
      <JListText style={{ color: "#503D5B", fontFamily: "Nunito_700Bold" }}>
        See patterns across your moods and habits ›
      </JListText>
      <JListText style={{ color: "#66586A", fontSize: 13 }}>
        Explore Pro for daily AI recaps, deeper weekly insights and earlier mood logs.
      </JListText>
    </Pressable>
  );
}
export function PricingModal() {
  const owner = useDaywriteStore((state) => state.data.ownerId);
  const pro = useDaywriteStore((state) => hasPro(state.entitlement));
  const expires = useDaywriteStore((state) => state.entitlement.expiresAt);
  const opened = usePricing((state) => state.owner === owner);
  const [offers, setOffers] = useState<SubscriptionOffer[]>([]);
  const [period, setPeriod] = useState<SubscriptionOffer["period"]>("monthly");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef(0);
  const purchaseLock = useRef(false);
  const c = useJournalColors();
  const toast = useToast();
  const load = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    try {
      if (Platform.OS !== "android")
        throw new Error(
          "Plans are available in the Google Play version of Daywrite.",
        );
      if (!(await authService.getSession()))
        throw new Error("Sign in with Google to see plans for your account.");
      const plans = await billingService.getOffers();
      if (request.current === token) {
        setOffers(plans);
        setPeriod((previous) =>
          plans.some((p) => p.period === previous)
            ? previous
            : (plans[0]?.period ?? previous),
        );
        setMessage(
          plans.length
            ? ""
            : "Google Play has no available plans for this account.",
        );
      }
    } catch (e) {
      if (request.current === token)
        setMessage(
          e instanceof Error ? e.message : "Could not load Google Play prices.",
        );
    } finally {
      if (request.current === token) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const pending = setTimeout(() => void load(), 0);
    const generation = request;
    return () => {
      clearTimeout(pending);
      generation.current++;
    };
  }, [owner, load]);
  const offer = offers.find((plan) => plan.period === period);
  const monthly = offers.find((o) => o.period === "monthly");
  const yearly = offers.find((o) => o.period === "yearly");
  const savings =
    monthly?.priceMicros &&
    yearly?.priceMicros &&
    monthly.currency &&
    monthly.currency === yearly.currency
      ? Math.floor(100 * (1 - yearly.priceMicros / (12 * monthly.priceMicros)))
      : 0;
  if (!opened) return null;
  const close = () => {
    if (!purchaseLock.current) usePricing.setState({ owner: null });
  };
  if (pro)
    return (
      <JournalModal title="Your subscription" compact onClose={close}>
        <View style={{ padding: 22, gap: 14 }}>
          <JListText style={s.heading}>Daywrite Pro is active</JListText>
          {expires && (
            <JListText>
              Access through {new Date(expires).toLocaleDateString()}
            </JListText>
          )}
          <JAction
            label="Manage or cancel in Google Play"
            onPress={() =>
              void billingService
                .manageSubscription()
                .catch(() => toast("Could not open Google Play.", "error"))
            }
          />
          <JAction secondary label="Close" onPress={close} />
        </View>
      </JournalModal>
    );
  const buy = async () => {
    if (!offer || purchaseLock.current) return;
    purchaseLock.current = true;
    setBusy(true);
    try {
      const result = await billingService.purchase(offer.id);
      if (useDaywriteStore.getState().data.ownerId !== owner) return;
      useDaywriteStore.getState().setEntitlement(
        {
          pro: result.isPro,
          expiresAt: result.expiresAt,
          verifiedAt: result.verifiedAt,
          source: result.source === "server" ? "server" : "none",
        },
        result.ownerId,
      );
      if (result.isPro) {
        usePricing.setState({ owner: null });
        toast("Daywrite Pro is active.");
      } else toast("Google Play has not confirmed the subscription yet.");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Purchase could not be completed.",
        "error",
      );
    } finally {
      purchaseLock.current = false;
      setBusy(false);
    }
  };
  return (
    <JournalModal title="Daywrite Pro" onClose={close} busy={busy}>
      <ScrollView contentContainerStyle={{ padding: 22, gap: 18 }}>
        <JListText style={s.heading}>Your journal, on your time.</JListText>
        <View style={s.pair}>
          {(["monthly", "yearly"] as const).map((value) => (
            <View key={value} style={s.half}>
              <HabitChoice
                label={value === "monthly" ? "Monthly" : "Yearly"}
                selected={period === value}
                onPress={() => {
                  if (!busy) setPeriod(value);
                }}
              />
              {value === "yearly" && savings > 0 && (
                <JListText
                  style={{
                    fontSize: 12,
                    color: c.dark ? "#9CDAB3" : "#336C48",
                    textAlign: "center",
                  }}
                >
                  Save {savings}% yearly
                </JListText>
              )}
            </View>
          ))}
        </View>
        <View
          style={{
            backgroundColor: "#393143",
            borderRadius: 26,
            padding: 24,
            borderWidth: 3,
            borderColor: "#DDBE96",
            gap: 14,
          }}
        >
          <JListText style={{ color: "#F2D7B8", fontFamily: "Nunito_700Bold" }}>
            DAYWRITE PRO
          </JListText>
          <JListText style={{ color: "white", fontSize: 32, lineHeight: 40 }}>
            {offer?.price || (loading ? "Loading…" : "Unavailable")}
          </JListText>
          <JListText style={{ color: "#E9DFEC" }}>
            {offer
              ? "Billed " + period + " through Google Play"
              : message || "This billing period is unavailable."}
          </JListText>
          {[
            "A Pro allowance for AI moment reflections",
            "Daily AI recaps with optional recap email",
            "Weekly AI insights connecting moods and habits",
            "Record moods and moments from earlier dates",
            "Personalize your journal with Pro color themes",
            "See your week in review on your Android home screen",
          ].map((item) => (
            <JListText key={item} style={{ color: "white" }}>
              ✓ {item}
            </JListText>
          ))}
        </View>
        <JListText style={{ color: c.muted }}>
          Free includes unlimited manual moments and habits, full history, charts, reminders, backup and three Android widgets. Sign in for an allowance of AI moment reflections and weekly recaps. See Settings → AI Usage for your current limits, usage and reset times.
        </JListText>
        <JAction
          disabled={busy || loading || !offer}
          label={
            busy
              ? "Opening Google Play…"
              : "Continue with " + period + " billing"
          }
          onPress={() => void buy()}
        />
        {!offer && !loading && (
          <JAction
            secondary
            label="Refresh Play prices"
            onPress={() => void load()}
          />
        )}
      </ScrollView>
    </JournalModal>
  );
}
