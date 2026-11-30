import { test, expect, type Page } from "@playwright/test";

function futureDay(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
async function reviewGoal(
  page: Page,
  title: string,
  customSchedule = false,
  checkOverlap = false,
) {
  await page.getByRole("textbox", { name: "My goal", exact: true }).fill(title);
  await page
    .getByRole("textbox", {
      name: "Why does this matter to you? (optional)",
      exact: true,
    })
    .fill("Make room for meaningful reading");
  await page.getByRole("button", { name: /Define my success$/ }).click();
  if (checkOverlap) {
    await page
      .getByRole("button", { name: "Help: How to measure progress" })
      .click();
    await expect(
      page.getByText(/Use whole items for books or problems/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }
  const target = page.getByRole("textbox", {
    name: "How much do you want to finish?",
    exact: true,
  });
  await target.fill("2");
  await target.press("End");
  await target.press(".");
  await target.press("5");
  await expect(target).toHaveValue("2.5");
  await target.fill("40");
  await page
    .getByRole("textbox", { name: "What are you counting?", exact: true })
    .fill("chapters");
  const current = page.getByRole("textbox", {
    name: "How much have you already done?",
    exact: true,
  });
  await current.fill("0");
  await current.press("End");
  await current.press(".");
  await current.press("5");
  await expect(current).toHaveValue("0.5");
  await current.fill("12");
  const start = await page
    .getByRole("textbox", { name: "Start date (YYYY-MM-DD)", exact: true })
    .inputValue();
  await page
    .getByRole("textbox", { name: "Target date (YYYY-MM-DD)", exact: true })
    .fill(futureDay(start, 60));
  await page
    .getByRole("button", { name: "Find my rhythm", exact: true })
    .click();
  if (customSchedule) {
    await page
      .getByRole("button", { name: "Custom dates", exact: true })
      .click();
    const dates = page.getByRole("textbox", {
      name: "Dates, separated by commas (YYYY-MM-DD)",
      exact: true,
    });
    // Type a delimiter as a real keyboard user: a controlled field must not
    // remove the comma before the next date can be entered.
    await dates.fill(start);
    await dates.press("End");
    await dates.press(",");
    await expect(dates).toHaveValue(`${start},`);
    await dates.fill(
      [0, 2, 4, 6, 8, 10, 12]
        .map((offset) => futureDay(start, offset))
        .join(", "),
    );
    await page.getByRole("button", { name: "Sun", exact: true }).click();
  }
  await page
    .getByRole("button", { name: "Build my plan", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Your journey is taking shape.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("First session preview", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Session title" }),
  ).toHaveCount(0);
  if (checkOverlap) {
    await page
      .getByRole("button", { name: /^Schedule overlaps \(\d+\)$/ })
      .click();
    await expect(page.getByText(/Bars use the same time scale/)).toBeVisible();
    await expect(
      page.getByText(/^1\. Study a new subject ·/).first(),
    ).toBeVisible();
    await expect(
      page.getByText(/^2\. Read more essays ·/).first(),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }
  await page.getByRole("button", { name: /Start my journey$/ }).click();
  await expect(
    page.getByText("Journey created", { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  return start;
}
async function firstJourney(page: Page) {
  await page.goto("/legacy-onboarding");
  await expect(
    page.getByRole("heading", {
      name: "Every big goal starts with one small step.",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("textbox", {
      name: "What should we call you? (optional)",
      exact: true,
    })
    .fill("QA reader");
  await page
    .getByRole("button", { name: /Let's take the first step$/ })
    .click();
  const start = await reviewGoal(page, "Read 40 chapters", true);
  await page.goto("/legacy-today");
  return start;
}

test("onboarding, custom dates, calendar, offline progress, private notes, recovery undo and responsive insights", async ({
  page,
  context,
}) => {
  const runtimeErrors: string[] = [];
  let testingOffline = false;
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().includes("favicon") &&
      !(
        testingOffline &&
        message.text().includes("net::ERR_INTERNET_DISCONNECTED")
      )
    )
      runtimeErrors.push(message.text());
  });
  const today = await firstJourney(page);
  await page.reload();
  await expect(
    page.getByRole("heading", {
      name: "A little closer, QA reader.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Read 40 chapters.*12 \/ 40 chapters/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Open calendar", exact: true })
    .click();
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await page.getByRole("button", { name: "Month", exact: true }).click();
  const nextDate = futureDay(today, 2);
  const nextDay = page.getByRole("button", {
    name: new RegExp(`^${nextDate},`),
  });
  if (!(await nextDay.count()))
    await page
      .getByRole("button", { name: "Next period", exact: true })
      .click();
  await nextDay.click();
  await expect(page.getByText(nextDate, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /Read 40 chapters Read your next pages 20 min/,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "output/playwright/calendar-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", {
      name: /Read 40 chapters Read your next pages 20 min/,
    })
    .click();
  await page
    .getByRole("textbox", {
      name: "Total progress this session (chapters)",
      exact: true,
    })
    .fill("2");
  await page
    .getByRole("textbox", { name: "Actual minutes", exact: true })
    .fill("10");
  await page
    .getByRole("textbox", { name: "A reflection (optional)", exact: true })
    .fill("A small amount still moved me forward");
  await page
    .getByRole("button", { name: "Save partial progress", exact: true })
    .click();
  await expect(
    page.getByText("partial", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  // Saving the same cumulative amount twice must not duplicate the ledger.
  await page
    .getByRole("button", { name: "Save partial progress", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open journey & notes", exact: true })
    .click();
  await expect(
    page.getByText("14 of 40 chapters", { exact: true }),
  ).toBeVisible();
  const journeyUrl = page.url();
  await page
    .getByRole("textbox", { name: "A thought for your journey", exact: true })
    .fill("Reading after a busy morning was a win.");
  await page
    .getByRole("button", { name: "Save private note", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Search your notes", exact: true })
    .fill("busy morning");
  await expect(
    page.getByText("Reading after a busy morning was a win.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Explore Rescue Mode$/ }).click();
  await page
    .getByRole("button", { name: "Accept this plan change", exact: true })
    .click();
  await expect(
    page.getByText("Accepted by you", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Undo this change", exact: true })
    .click();
  await expect(
    page.getByText("Reverted — progress preserved", { exact: true }),
  ).toBeVisible();
  await page.goto(journeyUrl);
  await expect(
    page.getByText("14 of 40 chapters", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Read 40 chapters.*partial$/ })
    .click();
  testingOffline = true;
  await context.setOffline(true);
  await page
    .getByRole("textbox", {
      name: "Total progress this session (chapters)",
      exact: true,
    })
    .fill("4");
  await page
    .getByRole("textbox", { name: "Actual minutes", exact: true })
    .fill("20");
  await page.getByRole("button", { name: /Complete this step$/ }).click();
  await expect(
    page.getByText("completed", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await context.setOffline(false);
  testingOffline = false;
  await page
    .getByRole("button", { name: "Open journey & notes", exact: true })
    .click();
  await expect(
    page
      .getByText("16 of 40 chapters", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await page.goto("/legacy-insights");
  await expect(
    page.getByRole("heading", { name: "40%", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "100%", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("1 / 1 due sessions", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1365, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "output/playwright/e2e-insights-desktop.png",
    fullPage: true,
  });
  expect(runtimeErrors).toEqual([]);
  await page.goto("/profile");
  await page.emulateMedia({ colorScheme: "dark" });
  const appearance = page.getByText(
    "App mode · Widgets always follow your device",
  );
  await expect(appearance).toHaveCSS("color", "rgb(195, 190, 212)");
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await expect(appearance).toHaveCSS("color", "rgb(93, 105, 124)");
  await page.reload();
  await expect(appearance).toHaveCSS("color", "rgb(93, 105, 124)");
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(appearance).toHaveCSS("color", "rgb(195, 190, 212)");
});

test("four active Free journeys are retained and the fifth creation is blocked", async ({
  page,
}) => {
  await firstJourney(page);
  for (const title of [
    "Read more essays",
    "Study a new subject",
    "Write a small story",
  ]) {
    await page.goto("/legacy-journeys");
    await page.getByRole("button", { name: /New$/ }).click();
    await reviewGoal(page, title, false, title === "Study a new subject");
  }
  await page.goto("/legacy-journeys");
  await expect(
    page.getByText("4 active journeys", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /New$/ }).click();
  await page
    .getByRole("textbox", { name: "My goal", exact: true })
    .fill("A fifth active goal");
  await page.getByRole("button", { name: /Define my success$/ }).click();
  await page
    .getByRole("button", { name: "Find my rhythm", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Build my plan", exact: true })
    .click();
  await page.getByRole("button", { name: /Start my journey$/ }).click();
  await expect(
    page.getByText(/Free includes four active journeys/).first(),
  ).toBeVisible();
  await page.goto("/legacy-journeys");
  await expect(
    page.getByText("4 active journeys", { exact: true }),
  ).toBeVisible();
});
