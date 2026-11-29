import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const fingerprintPackage = require.resolve("@expo/fingerprint/package.json");
const fingerprintRequire = createRequire(fingerprintPackage);
const matching = require(
  path.join(path.dirname(fingerprintPackage), "build/utils/Path.js"),
) as { isIgnoredPath: (file: string, patterns: string[]) => boolean };

describe("patched Expo fingerprint glob integration", () => {
  it("loads the scoped patched dependency", () => {
    expect(
      (fingerprintRequire("minimatch/package.json") as { version: string })
        .version,
    ).toBe("11.0.9");
  });
  it("preserves ignore, negation, nested dependency and Windows path behavior", () => {
    const patterns = [
      "**/node_modules/**",
      "**/.env*",
      "assets/**",
      "!assets/brand/**",
    ];
    expect(
      matching.isIgnoredPath("node_modules/expo/package.json", patterns),
    ).toBe(true);
    expect(
      matching.isIgnoredPath("../node_modules/expo/package.json", patterns),
    ).toBe(true);
    expect(matching.isIgnoredPath("src\\.env.local", patterns)).toBe(true);
    expect(matching.isIgnoredPath("assets/brand/icon.png", patterns)).toBe(
      false,
    );
    expect(matching.isIgnoredPath("src/core/engine.ts", patterns)).toBe(false);
  });
});
