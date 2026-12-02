import { expect, it } from "vitest";
import { homeHeadlines, journalTemplates } from "../src/journal/templates";
it("keeps every homepage headline shorter than 28 characters", () => {
  expect(homeHeadlines.length).toBeGreaterThan(1);
  expect(homeHeadlines.every((t) => t.length > 0 && t.length < 28)).toBe(true);
});
it("gives each quick journal its own guidance and starter", () => {
  expect(journalTemplates.length).toBeGreaterThan(2);
  expect(new Set(journalTemplates.map((t) => t.prompt)).size).toBe(
    journalTemplates.length,
  );
  expect(new Set(journalTemplates.map((t) => t.starter)).size).toBe(
    journalTemplates.length,
  );
});
