import type { ExpoConfig } from "expo/config";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withDangerousMod,
  withAppBuildGradle,
  withProjectBuildGradle,
  withSettingsGradle,
} from "@expo/config-plugins";

const windowsNativeObjectPaths = `
// Keep native object paths short enough for the Windows Ninja bundled with Android CMake.
if (System.getProperty("os.name").startsWith("Windows")) {
  def windowsNinja = rootProject.file("../.bootstrap/ninja/1.12.1/ninja.exe")
  if (!windowsNinja.isFile()) {
    throw new GradleException("Run powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-windows-ninja.ps1 from the repository root before building Android on Windows.")
  }
  allprojects { nativeProject ->
    ["com.android.application", "com.android.library"].each { pluginId ->
      nativeProject.pluginManager.withPlugin(pluginId) {
        nativeProject.extensions.getByName("androidComponents").finalizeDsl { androidDsl ->
          def isApp = pluginId == "com.android.application"
          def stagingPath = isApp ? "../.cxx" : "../.cxx/" + nativeProject.path.replace(':', '_')
          androidDsl.externalNativeBuild.cmake.buildStagingDirectory = nativeProject.rootProject.file(stagingPath)
          androidDsl.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_MAKE_PROGRAM=" + windowsNinja.absolutePath)
          androidDsl.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_OBJECT_PATH_MAX=" + (isApp ? "1024" : "230"))
        }
      }
    }
  }
}
`;

// Local release builds sign with the Play upload key when the
// DAYWRITE_UPLOAD_* Gradle properties are set (keep them in
// ~/.gradle/gradle.properties, never in the repository). EAS builds inject their
// own credentials, and unset properties keep Expo's debug-signing default.
const uploadKeySigningConfig = `
        if (findProperty('DAYWRITE_UPLOAD_STORE_FILE')) {
            release {
                storeFile file(findProperty('DAYWRITE_UPLOAD_STORE_FILE'))
                storePassword findProperty('DAYWRITE_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('DAYWRITE_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('DAYWRITE_UPLOAD_KEY_PASSWORD')
            }
        }`;

// React Native caches autolinking.json until package files change. An IDE Gradle
// sync during prebuild can cache the template's `com.helloworld` namespace, so
// app/build.gradle is tracked too and namespace changes regenerate the cache.
const defaultAutolinkingCommand =
  "ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand)";
const namespaceAwareAutolinkingCommand = `ex.autolinkLibrariesFromCommand(
      expoAutolinking.rnConfigCommand,
      file("../"),
      files("../yarn.lock", "../package-lock.json", "../package.json", "../react-native.config.js", "app/build.gradle")
    )`;

const config: ExpoConfig = {
  name: "Daywrite",
  slug: "daywrite",
  version: "2.0.0",
  scheme: "daywrite",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/brand/icon.png",
  android: {
    allowBackup: false,
    package: "com.ranger10sam.daywritemobile",
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON || "./credentials/google-services.json",
    // Starts above the previous Daywrite POC's 1.2.1 / 6; every Play upload needs a higher code.
    versionCode: 7,
    adaptiveIcon: {
      foregroundImage: "./assets/brand/adaptive-foreground.png",
      monochromeImage: "./assets/brand/monochrome.png",
      backgroundColor: "#FFF9F2",
    },
    permissions: ["POST_NOTIFICATIONS", "RECORD_AUDIO"],
    blockedPermissions: [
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
    [
      "expo-notifications",
      { icon: "./assets/brand/ic_notification.png", color: "#345849" },
    ],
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
    "expo-web-browser",
  ],
  experiments: { typedRoutes: false },
  extra: {
    supportEmail: "hello@formabit.in",
    privacyUrl: "https://formabit.in/privacy",
    termsUrl: "https://formabit.in/terms",
  },
};
const withWindowsNativeObjectPaths: ConfigPlugin = (expoConfig) =>
  withProjectBuildGradle(expoConfig, (gradle) => {
    const { contents } = gradle.modResults;
    if (contents.includes(windowsNativeObjectPaths)) return gradle;
    const previousPaths =
      /\/\/ Keep native object paths short enough for the Windows Ninja bundled with Android CMake\.\r?\nif \(System\.getProperty\("os.name"\)\.startsWith\("Windows"\)\) \{[\s\S]*?^}/m;
    if (previousPaths.test(contents)) {
      gradle.modResults.contents = contents.replace(
        previousPaths,
        windowsNativeObjectPaths.trim(),
      );
      return gradle;
    }
    const rootPlugin = 'apply plugin: "expo-root-project"';
    if (!contents.includes(rootPlugin)) {
      throw new Error(
        "Cannot configure Windows CMake paths: Expo root plugin not found.",
      );
    }
    gradle.modResults.contents = contents.replace(
      rootPlugin,
      `${windowsNativeObjectPaths}\n${rootPlugin}`,
    );
    return gradle;
  });

const withUploadKeySigning: ConfigPlugin = (expoConfig) =>
  withAppBuildGradle(expoConfig, (gradle) => {
    const { contents } = gradle.modResults;
    if (contents.includes("DAYWRITE_UPLOAD_STORE_FILE")) return gradle;
    const signingConfigs = /(signingConfigs\s*\{)/;
    const releaseSigning =
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (!signingConfigs.test(contents) || !releaseSigning.test(contents)) {
      throw new Error(
        "Cannot configure upload-key signing: Expo signing blocks not found.",
      );
    }
    gradle.modResults.contents = contents
      .replace(signingConfigs, `$1${uploadKeySigningConfig}`)
      .replace(
        releaseSigning,
        "$1signingConfig findProperty('DAYWRITE_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
      );
    return gradle;
  });

const withNamespaceAwareAutolinking: ConfigPlugin = (expoConfig) =>
  withSettingsGradle(expoConfig, (settings) => {
    const { contents } = settings.modResults;
    if (contents.includes(namespaceAwareAutolinkingCommand)) return settings;
    if (!contents.includes(defaultAutolinkingCommand)) {
      throw new Error(
        "Cannot track the Android namespace for autolinking: Expo autolinking command not found.",
      );
    }
    settings.modResults.contents = contents.replace(
      defaultAutolinkingCommand,
      namespaceAwareAutolinkingCommand,
    );
    return settings;
  });

const withNotificationIcon: ConfigPlugin = (expoConfig) => {
  const result = withAndroidManifest(expoConfig, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      mod.modResults,
    );
    for (const name of [
      "com.google.firebase.messaging.default_notification_icon",
      "expo.modules.notifications.default_notification_icon",
    ]) {
      AndroidConfig.Manifest.addMetaDataItemToMainApplication(
        application,
        name,
        "@drawable/ic_notification",
        "resource",
      );
    }
    return mod;
  });
  return withDangerousMod(result, [
    "android",
    async (mod) => {
      const directory = path.join(
        mod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "drawable",
      );
      await mkdir(directory, { recursive: true });
      await copyFile(
        path.join(
          mod.modRequest.projectRoot,
          "assets",
          "brand",
          "ic_notification.png",
        ),
        path.join(directory, "ic_notification.png"),
      );
      return mod;
    },
  ]);
};

export default withNamespaceAwareAutolinking(
  withUploadKeySigning(
    withWindowsNativeObjectPaths(withNotificationIcon(config)),
  ),
);
