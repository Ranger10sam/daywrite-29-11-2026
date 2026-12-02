import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const [, , clientFile = ".env", serverFile = ".env.server"] = process.argv;
const errors = [];
function read(path) {
  try {
    return parseEnv(readFileSync(path, "utf8"));
  } catch {
    errors.push(`${path} is missing or unreadable`);
    return {};
  }
}
const client = read(clientFile);
const server = read(serverFile);
function check(condition, message) {
  if (!condition) errors.push(message);
}
function required(values, keys) {
  for (const key of keys)
    check(Boolean(values[key]?.trim()), `${key} is required`);
}
function https(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
function publishable(value = "") {
  if (/^sb_publishable_\S+$/.test(value)) return true;
  try {
    return (
      JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString())
        .role === "anon"
    );
  } catch {
    return false;
  }
}
function googleCredentials(key) {
  if (!server[key]) return;
  try {
    const value = JSON.parse(
      Buffer.from(server[key], "base64").toString("utf8"),
    );
    check(
      value.client_email?.includes("@") &&
        value.private_key?.includes("BEGIN PRIVATE KEY"),
      `${key} is missing service account fields`,
    );
  } catch {
    errors.push(`${key} must be a base64-encoded service account JSON file`);
  }
}

required(client, [
  "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS",
  "EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS",
]);
required(server, [
  "AI_MODEL",
  "OPENAI_API_KEY",
  "BREVO_API_KEY",
  "BREVO_SENDER_EMAIL",
  "FCM_PROJECT_ID",
  "FCM_SERVICE_ACCOUNT_BASE64",
  "JOURNAL_CRON_SECRET",
  "GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64",
  "GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL",
]);
check(
  https(client.EXPO_PUBLIC_SUPABASE_URL),
  "EXPO_PUBLIC_SUPABASE_URL must be an HTTPS Supabase project URL",
);
if (client.EXPO_PUBLIC_SUPABASE_URL) {
  try {
    check(
      new URL(client.EXPO_PUBLIC_SUPABASE_URL).pathname === "/",
      "EXPO_PUBLIC_SUPABASE_URL must be the project origin without /api or another path",
    );
  } catch {
    /* The HTTPS check reports an invalid URL. */
  }
}
if (client.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  check(
    publishable(client.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be public",
  );
check(
  client.EXPO_PUBLIC_AUTH_REDIRECT_URL === "daywrite://auth/callback",
  "Set the Android auth redirect to daywrite://auth/callback",
);
check(
  client.EXPO_PUBLIC_AI_MODE === "remote" &&
    server.AI_PROVIDER === "remote" &&
    https(server.AI_API_BASE_URL),
  "Configure remote AI with an HTTPS provider",
);
check(
  client.EXPO_PUBLIC_SHOW_TEST_TOOLS === "false" &&
    server.JOURNAL_TEST_TOOLS === "false",
  "Explicitly disable production test controls",
);
check(
  server.ALLOWED_ORIGINS?.split(",").every((origin) => {
    try {
      return (
        new URL(origin.trim()).origin === origin.trim() && https(origin.trim())
      );
    } catch {
      return false;
    }
  }),
  "ALLOWED_ORIGINS must contain only exact HTTPS web origins",
);
check(
  server.GOOGLE_PLAY_PACKAGE_NAME === "com.ranger10sam.daywritemobile",
  "The Play package must match the Android app",
);
for (const key of ["GOOGLE_PLAY_PRODUCT_IDS", "GOOGLE_PLAY_BASE_PLAN_IDS"])
  check(
    Boolean(server[key]) && server[key] === client["EXPO_PUBLIC_" + key],
    `${key} must match on the client and server`,
  );
check(
  https(server.GOOGLE_PLAY_RTDN_AUDIENCE) &&
    server.GOOGLE_PLAY_RTDN_AUDIENCE.endsWith("/functions/v1/google-play-rtdn"),
  "GOOGLE_PLAY_RTDN_AUDIENCE must match the authenticated Pub/Sub push URL",
);
googleCredentials("GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64");
googleCredentials("FCM_SERVICE_ACCOUNT_BASE64");
if (server.JOURNAL_CRON_SECRET)
  check(
    server.JOURNAL_CRON_SECRET.length >= 32,
    "JOURNAL_CRON_SECRET must be at least 32 characters",
  );
if (
  client.EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY ||
  server.OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8
)
  check(
    /^[a-f0-9]{64}$/i.test(client.EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY ?? "") &&
      Boolean(server.OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8),
    "Offline Pro needs both halves of the signing keypair",
  );
const firebaseFile =
  process.env.GOOGLE_SERVICES_JSON ||
  client.GOOGLE_SERVICES_JSON ||
  "./credentials/google-services.json";
if (!existsSync(firebaseFile))
  errors.push("The GOOGLE_SERVICES_JSON file is missing");
else {
  try {
    const firebase = JSON.parse(readFileSync(firebaseFile, "utf8"));
    if (server.FCM_PROJECT_ID?.trim())
      check(
        firebase.project_info?.project_id === server.FCM_PROJECT_ID,
        "Firebase config and FCM_PROJECT_ID must use the same project",
      );
    check(
      firebase.client?.some(
        (item) =>
          item.client_info?.android_client_info?.package_name ===
          server.GOOGLE_PLAY_PACKAGE_NAME,
      ),
      "Firebase config must include the release Android package",
    );
  } catch {
    errors.push("The Firebase Android configuration is invalid");
  }
}
for (const key of Object.keys(client))
  check(
    !/^(OPENAI_|AI_API_KEY$|BREVO_|FCM_SERVICE_ACCOUNT|GOOGLE_PLAY_SERVICE_ACCOUNT|JOURNAL_CRON_SECRET|SUPABASE_SERVICE_ROLE_KEY|OFFLINE_ENTITLEMENT_PRIVATE_KEY)/.test(
      key,
    ),
    `${key} belongs in the server environment`,
  );

if (errors.length) {
  console.error(errors.map((error) => "- " + error).join("\n"));
  process.exitCode = 1;
} else
  console.log(
    "Production files passed local validation. Verify hosted credentials and Android delivery separately.",
  );
