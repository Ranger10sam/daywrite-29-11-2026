import { useState } from "react";
import { Platform } from "react-native";
import { z } from "zod";
import {
  Button,
  Card,
  ErrorText,
  Label,
  Screen,
} from "../../src/components/ui";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";
import { isLocalOnlyDevelopment } from "../../src/config/development";
import { invokeAuthenticated } from "../../src/services/api";
import { interpretUpdate } from "../../src/services/companion";
import { emptyCompanion } from "../../src/core/companion-schema";
import { localDate } from "../../src/core/schedule";
import { billingService } from "../../src/services/billing";
const Status = z.object({
  environment: z.string(),
  sandboxAllowed: z.boolean(),
  aiConfigured: z.boolean(),
  emailConfigured: z.boolean(),
  billingConfigured: z.boolean(),
  rtdnConfigured: z.boolean(),
  offlineSigningConfigured: z.boolean(),
  note: z.string(),
});
export default function Testing() {
  const { data } = useDaywriteStore();
  const [status, setStatus] = useState<z.infer<typeof Status> | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setResult("");
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "This check failed. Your goals have not changed.",
      );
    } finally {
      setBusy(false);
    }
  };
  if (!__DEV__ && process.env.EXPO_PUBLIC_SHOW_TEST_TOOLS !== "true")
    return (
      <Screen back title="Integration checks">
        <Label>Testing tools are disabled in this build.</Label>
      </Screen>
    );
  return (
    <Screen
      back
      title="Integration checks"
      subtitle="Development tools. These checks do not save goals or make purchases."
    >
      <Card>
        <Label>
          Platform: {Platform.OS}. Auth:{" "}
          {isLocalOnlyDevelopment()
            ? "bypassed for local development"
            : "real account mode"}
          . AI: {process.env.EXPO_PUBLIC_AI_MODE ?? "mock"}. Billing: direct
          Google Play.
        </Label>
        <Label>
          Sign in to your isolated development account to check the backend. No
          private keys are stored in the app.
        </Label>
      </Card>
      <Button
        label="Check backend configuration"
        loading={busy}
        onPress={() =>
          run(async () => {
            setStatus(
              await invokeAuthenticated(
                "integration-status",
                {},
                Status,
                data.ownerId,
              ),
            );
          })
        }
      />
      {status && (
        <Card>
          <Label>
            Server: {status.environment}. Verified Play sandbox access:{" "}
            {status.sandboxAllowed ? "allowed" : "not allowed"}.
          </Label>
          {(
            [
              ["AI", status.aiConfigured],
              ["Brevo email hook", status.emailConfigured],
              ["Google purchase verification", status.billingConfigured],
              ["Google lifecycle notifications", status.rtdnConfigured],
              ["Offline ticket signing", status.offlineSigningConfigured],
            ] as const
          ).map(([name, configured]) => (
            <Label key={name}>
              {name}:{" "}
              {configured
                ? "configuration present"
                : "configuration incomplete"}
            </Label>
          ))}
          <Label>{status.note}</Label>
        </Card>
      )}
      <Button
        label="Test real AI connection (uses API quota)"
        loading={busy}
        onPress={() =>
          run(async () => {
            if (
              process.env.EXPO_PUBLIC_AI_MODE !== "remote" ||
              isLocalOnlyDevelopment()
            )
              throw new Error(
                "Run npm run dev:e2e and sign in before testing real AI.",
              );
            const draft = await interpretUpdate(
              "I want to read twelve books next year.",
              emptyCompanion(),
              data.ownerId,
              localDate(new Date(), data.preferences.timezone),
            );
            if (draft.source !== "remote")
              throw new Error("This response was mock, not live AI.");
            setResult(
              `Authenticated AI returned a valid review draft with ${draft.operations.length} proposed changes and ${draft.questions.length} questions. Nothing was saved.`,
            );
          })
        }
      />
      <Button
        label="Query real Google Play offers (no charge)"
        loading={busy}
        variant="secondary"
        onPress={() =>
          run(async () => {
            const offers = await billingService.getOffers();
            setResult(
              offers.length
                ? offers.map((o) => `${o.period}: ${o.price}`).join(" · ")
                : "No eligible products were returned. Check product activation, package, Play account and license-test setup.",
            );
          })
        }
      />
      <Card>
        <Label>
          Email delivery must be tested by signing up, opening the verification
          link on this device, and requesting a password reset. Check the Brevo
          transactional log and your inbox. Do not use live customer addresses
          for tests.
        </Label>
        <Label>
          Use the normal Pro screen for an intentional license-test purchase.
          This page never launches a purchase flow.
        </Label>
      </Card>
      <ErrorText message={error} />
      {result ? (
        <Card>
          <Label accessibilityLiveRegion="polite">{result}</Label>
        </Card>
      ) : null}
    </Screen>
  );
}
