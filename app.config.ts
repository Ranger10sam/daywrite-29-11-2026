import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Daywrite",
  slug: "daywrite",
  version: "1.0.0",
  scheme: "daywrite",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/brand/icon.png",
  android: {
    allowBackup: false,
    package: "com.ranger10sam.daywritemobile",
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: "./assets/brand/adaptive-foreground.png",
      backgroundColor: "#FFF9F2",
    },
    permissions: ["POST_NOTIFICATIONS"],
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.READ_CONTACTS",
      "android.permission.SCHEDULE_EXACT_ALARM",
      "android.permission.USE_EXACT_ALARM",
    ],
  },
  ios: {
    bundleIdentifier: "com.ranger10sam.daywritemobile",
    supportsTablet: true,
  },
  web: {
    bundler: "metro",
    output: "single",
    name: "Daywrite — One Day Closer",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-notifications",
    "expo-font",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#FFF9F2",
        image: "./assets/brand/adaptive-foreground.png",
        imageWidth: 180,
      },
    ],
    ["expo-sqlite", { enableFTS: true, useSQLCipher: true }],
  ],
  experiments: { typedRoutes: false },
  extra: {
    supportEmail: "hello@formabit.in",
    privacyUrl: "https://formabit.in/privacy",
    termsUrl: "https://formabit.in/terms",
  },
};
export default config;
