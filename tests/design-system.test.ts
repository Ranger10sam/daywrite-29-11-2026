import { describe, expect, it } from "vitest";
import { themes } from "../src/theme/tokens";

function luminance(hex: string) {
  const rgb = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
}
function contrast(a: string, b: string) {
  const first = luminance(a),
    second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
describe("readable standard and premium theme tokens", () => {
  for (const [name, theme] of Object.entries(themes))
    it(`${name} body, muted and primary-button text meet 4.5:1`, () => {
      expect(contrast(theme.text, theme.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.muted, theme.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.muted, theme.background)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(theme.muted, theme.secondary)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(theme.onPrimary, theme.primary)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(theme.strong, theme.secondary)).toBeGreaterThanOrEqual(
        4.5,
      );
    });
});
