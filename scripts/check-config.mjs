import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(p, "utf8");
const app = read("app.config.ts");
const pkg = JSON.parse(read("package.json"));
const eas = JSON.parse(read("eas.json"));
const manifest = read(
  "modules/daywrite-widgets/android/src/main/AndroidManifest.xml",
);
assert(
  app.includes("com.ranger10sam.daywritemobile"),
  "Existing Play package must be preserved",
);
assert.equal(pkg.main, "expo-router/entry");
assert(
  !pkg.dependencies["react-native-purchases"],
  "Billing must use direct Google Play, without the removed intermediary SDK",
);
assert(
  read("modules/daywrite-widgets/android/build.gradle").includes(
    "com.android.billingclient:billing:9.1.0",
  ),
  "Direct Google billing dependency is required",
);
for (const name of ["development", "preview", "production"])
  assert(eas.build[name], `Missing ${name} build`);
assert.equal(eas.build.production.android.buildType, "app-bundle");
assert.equal(eas.build.development.developmentClient, true);
assert(
  app.includes("useSQLCipher: true"),
  "SQLCipher must be enabled for encrypted native persistence",
);
assert(
  app.includes("allowBackup: false"),
  "Exclude encrypted local databases from OS restore without their device-bound key",
);
assert(
  read("src/services/storage/encryptedDatabase.ts").includes("cipher_version"),
  "Native startup must verify cipher availability instead of falling back to plaintext",
);
assert.equal(
  (manifest.match(/android.appwidget.action.APPWIDGET_UPDATE/g) || []).length,
  4,
  "Four widget receivers required",
);
assert(
  !manifest.includes("SCHEDULE_EXACT_ALARM") &&
    !manifest.includes("USE_EXACT_ALARM"),
);
assert(
  fs.existsSync("package-lock.json"),
  "Reproducible dependency lock required",
);
assert(
  !fs.existsSync(".env") || read(".gitignore").split(/\r?\n/).includes(".env"),
  "Local secrets must be ignored",
);
assert(
  read(".gitignore").split(/\r?\n/).includes(".env.*"),
  "Server env files must stay ignored",
);
assert(
  !read(".env.example").includes("OPENAI_API_KEY="),
  "Private provider keys belong in the server template",
);
for (const file of [
  "src/services/auth/client.ts",
  "src/services/api/index.ts",
  "src/core/planning.ts",
]) {
  const source = read(file);
  assert(
    !source.includes("process.env.AI_API_KEY") &&
      !source.includes("process.env.SUPABASE_SERVICE_ROLE_KEY"),
    `Server secret referenced by client: ${file}`,
  );
}
if (process.env.NODE_ENV === "production")
  assert.notEqual(
    process.env.EXPO_PUBLIC_BILLING_MODE,
    "mock",
    "Mock billing cannot ship in production",
  );
console.log(
  "Build configuration and client secret-boundary checks passed. Native compilation and store verification are separate release gates.",
);
