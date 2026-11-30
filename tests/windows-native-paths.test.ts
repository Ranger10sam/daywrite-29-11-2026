import path from "node:path";
import type { ExportedConfig } from "@expo/config-plugins";
import { describe, expect, it } from "vitest";
import config from "../app.config";

async function applyNativePaths(contents: string) {
  const modConfig: ExportedConfig = config;
  const mod = modConfig.mods?.android?.projectBuildGradle;
  if (!mod) throw new Error("Android project build mod is missing.");
  const result = await mod({
    ...config,
    modRawConfig: config,
    modResults: {
      path: path.resolve("android", "build.gradle"),
      language: "groovy",
      contents,
    },
    modRequest: {
      projectRoot: process.cwd(),
      platformProjectRoot: path.resolve("android"),
      platform: "android",
      modName: "projectBuildGradle",
      introspect: false,
    },
  });
  return result.modResults.contents;
}

describe("Windows native build paths", () => {
  it("stages libraries separately and is stable across repeated prebuilds", async () => {
    const template =
      'allprojects { repositories { google() } }\napply plugin: "expo-root-project"\n';
    const result = await applyNativePaths(template);
    expect(result).toContain(
      'def stagingPath = isApp ? "../.cxx" : "../.cxx/" + nativeProject.path.replace(\':\', \'_\')',
    );
    expect(result).toContain(
      "androidDsl.externalNativeBuild.cmake.buildStagingDirectory = nativeProject.rootProject.file(stagingPath)",
    );
    expect(result).toContain(
      'arguments("-DCMAKE_MAKE_PROGRAM=" + windowsNinja.absolutePath)',
    );
    expect(result).toContain('(isApp ? "1024" : "230")');
    expect(await applyNativePaths(result)).toBe(result);
    expect(result).toContain(template.split("\n")[0]);
  });

  it.each(["\n", "\r\n"])(
    "replaces the previous app-only fix without leaving conflicting blocks (%j)",
    async (newline) => {
      const previous = [
        "// Keep native object paths short enough for the Windows Ninja bundled with Android CMake.",
        'if (System.getProperty("os.name").startsWith("Windows")) {',
        "  allprojects { nativeProject ->",
        '    ["com.android.application", "com.android.library"].each { pluginId ->',
        "      nativeProject.pluginManager.withPlugin(pluginId) {",
        '        nativeProject.extensions.getByName("androidComponents").finalizeDsl { androidDsl ->',
        '          def isApp = pluginId == "com.android.application"',
        "          if (isApp) {",
        '            androidDsl.externalNativeBuild.cmake.buildStagingDirectory = nativeProject.rootProject.file("../.cxx")',
        "          }",
        '          androidDsl.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_OBJECT_PATH_MAX=" + (isApp ? "250" : "230"))',
        "        }",
        "      }",
        "    }",
        "  }",
        "}",
        'apply plugin: "expo-root-project"',
      ].join(newline);
      const result = await applyNativePaths(previous);
      expect(result).not.toContain("if (isApp) {");
      expect(result.match(/buildStagingDirectory/g)).toHaveLength(1);
      expect(result).toContain("file(stagingPath)");
      expect(result.match(/CMAKE_MAKE_PROGRAM/g)).toHaveLength(1);
      expect(result).toContain('apply plugin: "expo-root-project"');
    },
  );
});
