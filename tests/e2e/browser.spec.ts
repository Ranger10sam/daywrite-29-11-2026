import { test, expect } from "@playwright/test";
test("journal private review, calendar logs, reload and focused settings", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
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
  await page.goto("/profile");
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Privacy", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
