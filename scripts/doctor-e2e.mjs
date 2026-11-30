import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
const app = {
  ...(existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}),
  ...process.env,
};
let missing = 0;
for (const name of [
  "EXPO_PUBLIC_SUPABASE_URL",
  "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
]) {
  const okay = Boolean(app[name]?.trim());
  console.log(`${okay ? "Present" : "MISSING"}: ${name}`);
  if (!okay) missing++;
}
console.log(
  "Native package: com.ranger10sam.daywritemobile. Billing: direct Google Play.",
);
console.log(
  `Google sign-in: ${app.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED === "true" ? "enabled" : "disabled"} (EXPO_PUBLIC_GOOGLE_AUTH_ENABLED).`,
);
// Local release signing reads DAYWRITE_UPLOAD_* Gradle properties (names only are checked).
const gradleProperties = join(
  process.env.GRADLE_USER_HOME || join(homedir(), ".gradle"),
  "gradle.properties",
);
const signing = existsSync(gradleProperties)
  ? parseEnv(readFileSync(gradleProperties, "utf8"))
  : {};
const storeFile = signing.DAYWRITE_UPLOAD_STORE_FILE?.replace(/\\\\/g, "\\");
console.log(
  storeFile
    ? `Local release signing: upload key ${existsSync(storeFile) ? "found" : "MISSING at DAYWRITE_UPLOAD_STORE_FILE"}; password/alias properties ${["DAYWRITE_UPLOAD_STORE_PASSWORD", "DAYWRITE_UPLOAD_KEY_ALIAS", "DAYWRITE_UPLOAD_KEY_PASSWORD"].every((name) => signing[name]?.trim()) ? "present" : "INCOMPLETE"}.`
    : "Local release signing: not configured; local release builds use the debug key (EAS builds use EAS credentials).",
);
console.log(
  "npm run dev:e2e enables real Auth + remote AI; dev:local enables guest + mock AI.",
);
if (existsSync(".env.server")) {
  const server = parseEnv(readFileSync(".env.server", "utf8"));
  for (const name of [
    "OPENAI_API_KEY",
    "BREVO_API_KEY",
    "BREVO_SENDER_EMAIL",
    "SEND_EMAIL_HOOK_SECRET",
    "GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64",
  ])
    console.log(
      `${server[name]?.trim() ? "Present locally" : "Not set locally"}: ${name}`,
    );
  console.log(
    "Local presence does not verify deployed secrets or account permissions. No secret values were printed.",
  );
} else
  console.log(
    "No local .env.server. Configure secrets directly in Supabase, or run npm run setup:services.",
  );
console.log(
  "Finish dashboard setup and device tests in docs/end-to-end-testing.md.",
);
process.exitCode = missing ? 1 : 0;
