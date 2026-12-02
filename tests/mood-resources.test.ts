import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it("keeps bundled mood drawables distinct when Android ignores extensions", () => {
  const directory = path.resolve("assets", "fluent-moods");
  const files = readdirSync(directory).filter((file) =>
    /\.(png|gif)$/.test(file),
  );
  const resourceNames = files.map((file) =>
    path
      .parse(file)
      .name.toLowerCase()
      .replace(/[^a-z0-9_]/g, ""),
  );
  expect(new Set(resourceNames).size).toBe(files.length);

  const source = readFileSync(
    path.resolve("src", "journal", "moodAssets.ts"),
    "utf8",
  );
  const references = [
    ...source.matchAll(
      /require\("\.\.\/\.\.\/assets\/fluent-moods\/([^"]+)"\)/g,
    ),
  ];
  expect(references).toHaveLength(files.length);
  for (const reference of references)
    expect(existsSync(path.join(directory, reference[1]!))).toBe(true);
});
