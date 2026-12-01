import { test, expect } from "@playwright/test";
test("conversation creates a reviewed roadmap, survives restart and exposes focused settings", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start my next chapter", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "What’s on your mind?" }),
  ).toBeVisible();
  await page
    .getByRole("textbox", {
      name: "Tell Daywrite what happened or what you want",
    })
    .fill("I want to read twelve books next year");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review before saving", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirm and save", exact: true })
    .click();
  await page.goto("/journeys");
  await expect(page.getByText("0 / 12 books", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("0 / 12 books", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Habits", exact: true }).click();
  await expect(page.getByText("0 / 12 books", { exact: true })).toHaveCount(0);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Appearance", exact: true }),
  ).toBeVisible();
  await page.goto("/insights");
  await page.getByRole("button", { name: "30 days", exact: true }).click();
  await expect(page.getByText("YOUR RHYTHM, NOT A SCORE")).toBeVisible();
  expect(errors).toEqual([]);
});
