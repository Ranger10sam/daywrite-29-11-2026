import { test, expect } from "@playwright/test";
import { EntrySchema } from "../../src/journal/model";
import { dayRevision } from "../../src/journal/daily";

test("mood emoji animate before and after selection and respect reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Begin your journal", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        ["joyful", "calm", "neutral", "tense", "low"].every((mood) =>
          performance
            .getEntriesByType("resource")
            .some((entry) => entry.name.includes(`${mood}.gif`)),
        ),
      ),
    )
    .toBe(true);
  const joyful = page.getByRole("button", { name: "joyful", exact: true });
  const calm = page.getByRole("button", { name: "calm", exact: true });
  await expect(joyful.getByTestId("mood-joyful-animated")).toBeVisible();
  await joyful.click();
  await expect(joyful.getByTestId("mood-joyful-animated")).toBeVisible();
  await expect(joyful.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(calm.getByTestId("mood-calm-animated")).toBeVisible();
  await calm.click();
  await expect(joyful.getByTestId("mood-joyful-animated")).toBeVisible();
  await expect(calm.getByTestId("mood-calm-animated")).toBeVisible();
  await expect(calm.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(calm.locator("img")).toHaveJSProperty("naturalWidth", 192);
  await page.context().setOffline(true);
  await joyful.click();
  await expect(joyful.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(joyful.locator("img")).toHaveJSProperty("naturalWidth", 192);
  await page.context().setOffline(false);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.getByRole("button", { name: "joyful", exact: true }).click();
  await expect(
    page
      .getByRole("button", { name: "joyful", exact: true })
      .getByTestId("mood-joyful-still"),
  ).toBeVisible();
});

test("settings icons react to a press and keep navigation accessible", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Begin your journal", exact: true })
    .click();
  await page.getByRole("tab", { name: "Settings", exact: true }).click();
  const account = page.getByRole("button", { name: "Account", exact: true });
  const icon = account.locator('[aria-hidden="true"] svg').first();
  await expect(icon).toBeVisible();
  const before = await icon.evaluate((element) => element.outerHTML);
  const bounds = await account.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(
    bounds!.x + bounds!.width / 2,
    bounds!.y + bounds!.height / 2,
  );
  await page.mouse.down();
  await expect
    .poll(() => icon.evaluate((element) => element.outerHTML))
    .not.toBe(before);
  await page.mouse.up();
  await expect(page.getByRole("textbox", { name: "Your name" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const reducedAccount = page.getByRole("button", {
    name: "Account",
    exact: true,
  });
  const reducedIcon = reducedAccount
    .locator('[aria-hidden="true"] svg')
    .first();
  await expect(reducedIcon).toBeVisible();
  const still = await reducedIcon.evaluate((element) => element.outerHTML);
  const reducedBounds = await reducedAccount.boundingBox();
  expect(reducedBounds).not.toBeNull();
  await page.mouse.move(
    reducedBounds!.x + reducedBounds!.width / 2,
    reducedBounds!.y + reducedBounds!.height / 2,
  );
  await page.mouse.down();
  await page.waitForTimeout(300);
  expect(await reducedIcon.evaluate((element) => element.outerHTML)).toBe(
    still,
  );
  await page.mouse.up();
  expect(errors).toEqual([]);
});

test("AI usage has a dedicated settings page and an honest signed-out state", async ({ page }) => {
  await page.goto("/profile");
  await expect(page.getByText("Reflections on your moments", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "AI Usage", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/ai-usage$/);
  await expect(page.getByText("Sign in to see your AI allowance.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await expect(page.getByRole("button", { name: "AI Usage", exact: true })).toBeVisible();
});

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
      name: "Write a mood log",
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
  await page
    .getByRole("textbox", { name: "Add tags", exact: true })
    .fill("Nature");
  await page
    .getByRole("button", { name: "Create tag nature", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Remove tag nature", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "A title", exact: true }),
  ).toHaveValue("A moment from today");
  await expect(
    page.getByRole("textbox", {
      name: "What happened · one per line",
      exact: true,
    }),
  ).toHaveValue("I walked in the park. I learned to slow down.");
  await page
    .getByRole("button", { name: "Save to journal", exact: true })
    .click();
  await page
    .getByRole("button", { name: "See all journal logs", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Next week", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Journal date 2026-12-04", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Journal date 2026-12-02", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Past moments · Pro", exact: true }),
  ).toBeDisabled();
  await page.getByRole("link", { name: "Back to today", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Open A moment from today",
      exact: true,
    }),
  ).toHaveCount(1);
  await page
    .getByRole("button", { name: "Open A moment from today", exact: true })
    .click();
  await expect(
    page
      .getByTestId("journal-modal-panel")
      .getByText("I walked in the park. I learned to slow down.", {
        exact: true,
      }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close journal", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "Open A moment from today",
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
  await expect(
    page.getByRole("button", {
      name: "Open insights for 2026-12-03",
      exact: true,
    }),
  ).toBeDisabled();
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
  await page
    .getByRole("button", { name: "Close journal", exact: true })
    .click();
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

test("floating tabs stay centered and rapid switching does not hide scenes", async ({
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
  const bar = page.getByTestId("journal-floating-tab-bar");
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(bar).toBeVisible();
    await expect
      .poll(async () => {
        const box = await bar.boundingBox();
        return box
          ? Math.abs(box.x + box.width / 2 - viewport.width / 2)
          : Infinity;
      })
      .toBeLessThan(2);
    const box = await bar.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height - 11);
  }
  for (let i = 0; i < 3; i++)
    for (const [label, title] of [
      ["Logs", "Your days, held gently."],
      ["Insights", "A little perspective."],
      ["Settings", "A space that feels like you."],
      ["Today", "A softer place"],
    ]) {
      await page.getByRole("tab", { name: label, exact: true }).click();
      // Navigation feedback must not start CSS/Web Animations in the bar.
      expect(
        await bar.evaluate(
          (element) => element.getAnimations({ subtree: true }).length,
        ),
      ).toBe(0);
      await expect(
        page.getByRole("tab", { name: label, exact: true }),
      ).toHaveAttribute("aria-selected", "true");
      const heading =
        label === "Today"
          ? page.getByRole("heading").first()
          : page.getByRole("heading", { name: title, exact: true });
      await expect(heading).toBeVisible();
      await expect
        .poll(() =>
          heading.evaluate((element) => {
            for (
              let node: Element | null = element;
              node;
              node = node.parentElement
            )
              if (Number(getComputedStyle(node).opacity) < 1) return false;
            return true;
          }),
        )
        .toBe(true);
    }
  await expect(
    page.getByRole("button", {
      name: "Write a mood log",
      exact: true,
    }),
  ).toBeVisible();
  // Both homepage entry points must open exactly one editor and return to Today.
  for (const name of ["Write about a moment", "Write about a learning"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(
      page.getByRole("textbox", { name: "Your journal entry", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("journal-modal-panel")).toHaveCount(1);
    await page
      .getByRole("button", { name: "Close journal", exact: true })
      .click();
    await expect(page.getByTestId("journal-modal-panel")).toHaveCount(0);
    await expect(
      page.getByRole("tab", { name: "Today", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
  }
  await page.getByRole("tab", { name: "Today", exact: true }).click();
  await page.getByRole("tab", { name: "Today", exact: true }).click();
  await page.getByRole("tab", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Appearance", exact: true }),
  ).toBeVisible();
  for (const name of ["Appearance", "Privacy", "Account", "About Daywrite"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: `Settings / ${name}`, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Go back", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Appearance", exact: true }),
    ).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("journal sheet dismisses from the backdrop and handle, and free Insights opens weekly", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", {name:"Begin your journal"}).click();
  const open = page.getByRole("button", {name:"Write a mood log"});
  const sheet = page.getByTestId("journal-modal-panel");
  await open.click();
  await expect(sheet).toBeVisible();
  const box = await sheet.boundingBox();
  if (!box || box.y <= 1) throw new Error("Missing backdrop above sheet");
  await page.mouse.click(box.x+box.width/2,box.y/2);
  await expect(sheet).toBeHidden();
  await open.click();
  const handle = await page.getByTestId("journal-modal-handle").boundingBox();
  if (!handle) throw new Error("Missing sheet handle");
  const x = handle.x+handle.width/2, y = handle.y+handle.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,y+90,{steps:8});
  await page.mouse.up();
  await expect(sheet).toBeHidden();
  await page.getByRole("tab",{name:"Insights",exact:true}).click();
  await expect(page.getByRole("tab",{name:"Weekly",exact:true})).toHaveAttribute("aria-selected","true");
  await page.getByRole("tab",{name:"Daily · Pro"}).click();
  await expect(page.getByRole("button",{name:"Explore Daywrite Pro",exact:true})).toBeVisible();
});
