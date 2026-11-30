import type { ExpoConfig } from "expo/config";
import { withProjectBuildGradle } from "@expo/config-plugins";

const windowsNativeObjectPaths = `
// Keep native object paths short enough for the Windows Ninja bundled with Android CMake.
if (System.getProperty("os.name").startsWith("Windows")) {
  allprojects { nativeProject ->
    ["com.android.application", "com.android.library"].each { pluginId ->
      nativeProject.pluginManager.withPlugin(pluginId) {
        nativeProject.extensions.getByName("androidComponents").finalizeDsl { androidDsl ->
          def isApp = pluginId == "com.android.application"
          if (isApp) {
            androidDsl.externalNativeBuild.cmake.buildStagingDirectory = nativeProject.rootProject.file("../.cxx")
          }
          androidDsl.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_OBJECT_PATH_MAX=" + (isApp ? "250" : "230"))
        }
      }
    }
  }
}
`;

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
export default withProjectBuildGradle(config, (gradle) => {
  const { contents } = gradle.modResults;
  if (contents.includes(windowsNativeObjectPaths)) return gradle;
  const rootPlugin = 'apply plugin: "expo-root-project"';
  if (!contents.includes(rootPlugin)) {
    throw new Error("Cannot configure Windows CMake paths: Expo root plugin not found.");
  }
  gradle.modResults.contents = contents.replace(
    rootPlugin,
    `${windowsNativeObjectPaths}\n${rootPlugin}`,
  );
  return gradle;
});
