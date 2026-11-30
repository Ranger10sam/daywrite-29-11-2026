import { test, expect } from "@playwright/test";

test("conversational roadmap, book baseline, reviewed activity, correction, undo and offline persistence", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (event) => {
    if (
      event.type() === "error" &&
      !event.text().includes("net::ERR_INTERNET_DISCONNECTED")
    )
      errors.push(event.text());
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start my next chapter", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Tell Daywrite", exact: true })
    .first()
    .click();
  const input = page.getByRole("textbox", {
    name: "Tell Daywrite what happened or what you want",
    exact: true,
  });
  await input.fill("I want to read twelve books next year");
  await page
    .getByRole("button", { name: "Prepare my update", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Review before saving", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirm and save", exact: true })
    .click();
  await page.getByRole("button", { name: "Roadmap", exact: true }).click();
  await expect(page.getByText("0 / 12 books", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Add a child goal", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Atomic Habits");
  await page
    .getByRole("textbox", { name: "Total pages", exact: true })
    .fill("320");
  await page
    .getByRole("textbox", {
      name: "Starting page (not new activity)",
      exact: true,
    })
    .fill("84");
  await page
    .getByRole("button", { name: "Review manual update", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm and save", exact: true })
    .click();
  await input.fill("I read another eighteen pages of Atomic Habits");
  await page
    .getByRole("button", { name: "Prepare my update", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Recorded amount", exact: true }),
  ).toHaveValue("18");
  await page
    .getByRole("textbox", { name: "Recorded amount", exact: true })
    .fill("15");
  await page
    .getByRole("button", { name: "Confirm and save", exact: true })
    .click();
  await page.getByRole("button", { name: "Roadmap", exact: true }).click();
  await expect(page.getByText("99 / 320 pages", { exact: true })).toBeVisible();
  await expect(page.getByText("0 / 12 books", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Insights", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Correct this activity", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Recorded amount", exact: true })
    .fill("10");
  await page
    .getByRole("button", { name: "Confirm and save", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Insights", exact: true })
    .first()
    .click();
  await expect(
    page.getByText("Atomic Habits: 94 / 320 pages", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Undo latest update", exact: true })
    .click();
  await expect(
    page.getByText("Atomic Habits: 99 / 320 pages", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Tell Daywrite", exact: true })
    .first()
    .click();
  await input.fill("I'm on page 110 now");
  await page
    .getByRole("button", { name: "Atomic Habits", exact: true })
    .click();
  await context.setOffline(true);
  await page
    .getByRole("button", { name: "Prepare my update", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm and save", exact: true })
    .click();
  await context.setOffline(false);
  await page.reload();
  await page.getByRole("button", { name: "Roadmap", exact: true }).click();
  await expect(
    page.getByText("110 / 320 pages", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "output/playwright/companion-reading-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1365, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
