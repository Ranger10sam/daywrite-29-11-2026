import { test, expect } from "@playwright/test";
import { EntrySchema } from "../../src/journal/model";
import { dayRevision } from "../../src/journal/daily";
test("journal private review, calendar logs, reload and focused settings", async ({
  page,
}) => {
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date("2026-12-03T08:00:00Z") });
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Your name (optional)" })
    .fill("Alex");
  await page
    .getByRole("button", { name: "Begin your journal", exact: true })
    .click();
  await expect(
    page.getByText(/Good (morning|afternoon|evening), Alex/),
  ).toBeVisible();
  await page.getByRole("button", { name: "calm", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Write a little, feel a little lighter",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Speak your reflection", exact: true }),
  ).toBeVisible();
  const editor = page.getByTestId("journal-modal-panel");
  await expect(editor).toBeVisible();
  const dialogBox = await editor.boundingBox();
  expect(dialogBox?.width).toBeLessThan(390);
  await page
    .getByRole("textbox", { name: "Your journal entry", exact: true })
    .fill("I walked in the park. I learned to slow down.");
  await page
    .getByRole("button", { name: "Keep it private", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "A title", exact: true }),
  ).toHaveValue("I walked in the park");
  await page
    .getByRole("button", { name: "Save to journal", exact: true })
    .click();
  await page
    .getByRole("button", { name: "See all journal logs", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Next month", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Journal date 2026-12-04", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Journal date 2026-12-02", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Past pages · Pro", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Back to today", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Open I walked in the park",
      exact: true,
    }),
  ).toHaveCount(1);
  await page
    .getByRole("button", { name: "Open I walked in the park", exact: true })
    .click();
  await expect(
    page.getByText("I walked in the park. I learned to slow down.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close page", exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "Open I walked in the park",
      exact: true,
    }),
  ).toBeVisible();
  for (const width of [390, 800]) {
    await page.setViewportSize({ width, height: 844 });
    const bar = await page.getByRole("tablist").boundingBox();
    expect(bar).not.toBeNull();
    expect(Math.abs(bar!.x + bar!.width / 2 - width / 2)).toBeLessThanOrEqual(
      1,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/insights");
  await page
    .getByRole("button", { name: "Open insights for 2026-12-03", exact: true })
    .click();
  await expect(
    page.getByText("Every page from this day", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Reflect on this day with AI",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Read I walked in the park", exact: true })
    .click();
  await expect(
    page.getByText("I walked in the park. I learned to slow down.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close page", exact: true }).click();
  await page.getByRole("button", { name: "Close day", exact: true }).click();
  await page.clock.fastForward(24 * 60 * 60 * 1000);
  const saved = EntrySchema.array().parse(
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) =>
        item.startsWith("daywrite-journal-v1:"),
      );
      return JSON.parse(localStorage.getItem(key!)!);
    }),
  );
  await page.evaluate(
    (summary) =>
      localStorage.setItem(
        `daywrite-journal-summaries-v1:${summary.ownerId}`,
        JSON.stringify([summary]),
      ),
    {
      ownerId: saved[0]!.ownerId,
      date: "2026-12-03",
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-04T08:00:00Z",
      revision: dayRevision(saved),
      summary: "A quiet walk and a lesson in slowing down.",
      suggestion: "Perhaps leave room for another peaceful moment tomorrow.",
    },
  );
  await page.reload();
  await page
    .getByRole("button", { name: "Open insights for 2026-12-03", exact: true })
    .click();
  await expect(
    page
      .getByTestId("journal-modal-panel")
      .getByText("A quiet walk and a lesson in slowing down.", {
        exact: true,
      }),
  ).toBeVisible();
  await expect(
    page.getByText("Perhaps leave room for another peaceful moment tomorrow.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close day", exact: true }).click();
  await page.goto("/profile");
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Sage · Free", exact: true }).click();
  await page.getByRole("button", { name: "dark", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Peach sunrise · Pro", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Lavender dusk · Pro", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Privacy", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
