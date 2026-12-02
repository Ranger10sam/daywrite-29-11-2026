import path from "node:path";
import type { ExportedConfig } from "@expo/config-plugins";
import { expect, it } from "vitest";
import config from "../app.config";

it("sets the selected icon for both Firebase and Expo notifications", async () => {
  const modConfig: ExportedConfig = config;
  const mod = modConfig.mods?.android?.manifest;
  if (!mod) throw new Error("Android manifest mod is missing.");
  const result = await mod({
    ...config,
    modRawConfig: config,
    modResults: {
      manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        queries: [],
        application: [
          {
            $: { "android:name": ".MainApplication" },
            "meta-data": [
              {
                $: {
                  "android:name":
                    "com.google.firebase.messaging.default_notification_icon",
                  "android:resource": "@drawable/notification_icon",
                },
              },
            ],
          },
        ],
      },
    },
    modRequest: {
      projectRoot: process.cwd(),
      platformProjectRoot: path.resolve("android"),
      platform: "android",
      modName: "manifest",
      introspect: false,
    },
  });
  const metadata = result.modResults.manifest.application?.[0]?.["meta-data"];
  for (const name of [
    "com.google.firebase.messaging.default_notification_icon",
    "expo.modules.notifications.default_notification_icon",
  ]) {
    const items = metadata?.filter((item) => item.$["android:name"] === name);
    expect(items).toHaveLength(1);
    expect(items?.[0]?.$["android:resource"]).toBe("@drawable/ic_notification");
  }
});
