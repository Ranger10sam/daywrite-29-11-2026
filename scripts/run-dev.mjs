import { copyFileSync, constants } from "node:fs";
import { spawn } from "node:child_process";
try {
  copyFileSync(".env.example", ".env", constants.COPYFILE_EXCL);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
const mode = process.argv[2];
const args = process.argv.slice(3);
if (!["local", "e2e", "e2e-web"].includes(mode))
  throw new Error("Choose local, e2e, or e2e-web.");
const local = mode === "local";
const child = spawn(
  process.execPath,
  [
    "node_modules/expo/bin/cli",
    "start",
    mode === "e2e-web" ? "--web" : "--dev-client",
    "--clear",
    ...args,
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      EXPO_PUBLIC_DEV_AUTH_ENABLED: local ? "false" : "true",
      EXPO_PUBLIC_SHOW_TEST_TOOLS: local ? "false" : "true",
      EXPO_PUBLIC_E2E_TOKEN_USAGE: local ? "false" : "true",
      EXPO_PUBLIC_AI_MODE: local ? "mock" : "remote",
      ...(mode === "e2e-web"
        ? {
            EXPO_PUBLIC_AUTH_REDIRECT_URL:
              process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL ||
              "http://localhost:8081/auth/callback",
          }
        : {}),
    },
  },
);
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
