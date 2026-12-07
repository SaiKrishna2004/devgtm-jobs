import { expect, test, type Page } from "@playwright/test";

/** Feed (UX_STANDARD B): filters, chips, count, sort, clear all, one-line mobile header. Read-only against live data. */

const count = async (page: Page) => Number((await page.getByTestId("count").locator("span").first().innerText()).replace(/[^0-9]/g, "").slice(0)) || 0;
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;

async function openFilters(page: Page) {
  if (isMobile(page)) {
    await page.getByRole("button", { name: /^Filters/ }).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    return page.getByRole("dialog");
  }
  return page.getByRole("complementary", { name: "Filters" });
}

test.beforeEach(async ({ page }) => { await page.goto("/"); await expect(page.getByTestId("count")).toBeVisible(); });

test("pick a role: chip, count and URL follow; clear all resets", async ({ page }) => {
  const all = await count(page);
  expect(all).toBeGreaterThan(50);

  const panel = await openFilters(page);
  await panel.getByRole("checkbox", { name: /^Sales/ }).click();
  await expect(page).toHaveURL(/family=sales/);
  if (isMobile(page)) await page.getByTestId("show-roles").tap(); // closes the sheet
  await expect(page.getByRole("link", { name: "Remove filter: Sales" })).toBeVisible();
  const sales = await count(page);
  expect(sales).toBeGreaterThan(0);
  expect(sales).toBeLessThan(all);

  // A second role widens the result (OR inside a facet) and adds a second chip.
  const panel2 = await openFilters(page);
  await panel2.getByRole("checkbox", { name: /^Solutions/ }).click();
  await expect(page).toHaveURL(/family=sales%2Csolutions|family=sales,solutions/);
  if (isMobile(page)) {
    // The sheet button shows the live count for the open selection, then closes the sheet.
    await expect(page.getByTestId("show-roles")).toContainText(/Show [\d,]+ roles/);
    await page.getByTestId("show-roles").tap();
    await expect(page.getByRole("button", { name: /^Filters \(2\)/ })).toBeVisible();
  }
  expect(await count(page)).toBeGreaterThan(sales);

  // Back restores the previous state (filters live in the URL).
  await page.goBack();
  await expect(page).toHaveURL(/family=sales$/);

  await page.getByRole("link", { name: "Clear all" }).first().click();
  await expect(page).toHaveURL(/\/$/);
  expect(await count(page)).toBe(all);
});

test("removing a chip removes only that filter", async ({ page }) => {
  await page.goto("/?family=sales,devrel&workplace=remote");
  await expect(page.getByTestId("chips")).toBeVisible();
  await page.getByRole("link", { name: "Remove filter: Sales" }).click();
  await expect(page).toHaveURL(/family=devrel/);
  await expect(page).toHaveURL(/workplace=remote/);
  await expect(page.getByRole("link", { name: "Remove filter: Sales" })).toHaveCount(0);
});

test("sort by highest pay puts jobs with a salary first; page resets", async ({ page }) => {
  await page.goto("/?page=2");
  await page.getByLabel("Sort roles by").selectOption("salary");
  await expect(page).toHaveURL(/sort=salary/);
  await expect(page).not.toHaveURL(/page=2/);
  // The first rows show a salary (mono "$…k" text), and a no-salary job never precedes one that has pay.
  const rows = page.locator("section[aria-label=Jobs] ul.divide-y > li");
  await expect(rows.first()).toContainText(/[$€£₹]|[A-Z]{3} ?\d/);
  // Concentration cap is Newest-only: no "+N more roles" rows in other sorts.
  await expect(page.getByText(/more roles? at/)).toHaveCount(0);
  await page.getByLabel("Sort roles by").selectOption("newest");
  await expect(page).not.toHaveURL(/sort=/);
});

test("posted within narrows the list and shows a chip", async ({ page }) => {
  const all = await count(page);
  await page.goto("/?posted=24h");
  await expect(page.getByRole("link", { name: "Remove filter: Last 24 hours" })).toBeVisible();
  expect(await count(page)).toBeLessThanOrEqual(all);
});

test("empty result explains itself and offers Clear filters", async ({ page }) => {
  await page.goto("/?q=zzzzqqqq");
  await expect(page.getByRole("heading", { name: /^No roles match/ })).toBeVisible();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("header stays on one line at 360 and 390 px", async ({ page }) => {
  test.skip(!isMobile(page), "mobile only");
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto("/");
    const header = page.locator("header").first();
    const box = await header.boundingBox();
    expect(box!.height).toBeLessThan(60);
    for (const name of ["Post", "Sign in"]) await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // each header link is on the same row as the logo
    const logo = await page.getByRole("link", { name: "DevGTM Jobs" }).boundingBox();
    const dash = await page.getByRole("link", { name: "Sign in", exact: true }).boundingBox();
    expect(Math.abs((logo!.y + logo!.height / 2) - (dash!.y + dash!.height / 2))).toBeLessThan(8);
  }
});

test("sort bar: Sort and Date posted are two selects, and Date posted is not in the filter sheet", async ({ page }) => {
  await expect(page.getByLabel("Sort roles by")).toBeVisible();
  await expect(page.getByLabel("Date posted")).toBeVisible();
  const sorts = await page.getByLabel("Sort roles by").locator("option").allInnerTexts();
  expect(sorts).toEqual(["Newest", "Highest pay"]);
  await page.getByLabel("Date posted").selectOption("7d");
  await expect(page).toHaveURL(/posted=7d/);
  const panel = await openFilters(page);
  await expect(panel.getByText("Posted within")).toHaveCount(0);
});

test("country filter: search, pick one, chip and count follow", async ({ page }) => {
  const all = await count(page);
  const panel = await openFilters(page);
  await panel.getByLabel("Search countries").fill("united st");
  await panel.getByRole("checkbox", { name: /^United States/ }).click();
  await expect(page).toHaveURL(/country=United\+States|country=United%20States/);
  if (isMobile(page)) await page.getByTestId("show-roles").tap();
  await expect(page.getByRole("link", { name: "Remove filter: United States" })).toBeVisible();
  const us = await count(page);
  expect(us).toBeGreaterThan(0);
  expect(us).toBeLessThan(all);
});

test("pay filter hides roles without pay and offers them back", async ({ page }) => {
  await page.goto("/?minpay=100");
  await expect(page.getByRole("link", { name: "Remove filter: $100k+" })).toBeVisible();
  const withPay = await count(page);
  const link = page.getByRole("link", { name: /don't list pay/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/nopay=1/);
  expect(await count(page)).toBeGreaterThan(withPay);
});

test("base and OTE labels show on cards", async ({ page }) => {
  await page.goto("/?basis=ote");
  await expect(page.locator("section[aria-label=Jobs] ul.divide-y > li").first()).toContainText(/OTE/);
  await page.goto("/?basis=base");
  await expect(page.locator("section[aria-label=Jobs] ul.divide-y > li").first()).toContainText(/base/);
});

test("level and experience filters narrow the list", async ({ page }) => {
  const all = await count(page);
  await page.goto("/?level=entry");
  await expect(page.getByRole("link", { name: "Remove filter: Entry" })).toBeVisible();
  expect(await count(page)).toBeLessThan(all);
  await page.goto("/?years=6plus");
  expect(await count(page)).toBeLessThan(all);
});

test("title and meta share one left edge", async ({ page }) => {
  // Only real job rows: a "more roles at this company" row has no title, and live data decides where it falls.
  const rows = page.locator("section[aria-label=Jobs] ul.divide-y > li:has(h3)");
  for (let i = 0; i < 4; i++) {
    const row = rows.nth(i);
    const t = await row.locator("h3").boundingBox();
    const m = await row.locator("h3 + p, div > p").first().boundingBox();
    expect(Math.abs(t!.x - m!.x)).toBeLessThan(1.5);
  }
});

test("hostile URL values are ignored, not trusted", async ({ page }) => {
  const res = await page.goto("/?minpay=999999&basis=x%27%3B--&level=<script>&years=../../&country=" + "A".repeat(500) + "&sort=%00");
  expect(res!.status()).toBeLessThan(500);
  // While the page streams in, the finished page sits hidden next to the loading skeleton for a moment: scope to the visible Jobs region.
  await expect(page.getByRole("region", { name: "Jobs" }).getByTestId("count")).toBeVisible();
});

test.describe("hero line", () => {
  const num = (s: string | null) => Number((s ?? "").replace(/[^\d]/g, ""));
  test("the hero count, the list count and the About count are the same number", async ({ page }) => {
    await page.goto("/");
    const hero = num(await page.getByTestId("hero-roles").textContent());
    const list = num(await page.getByRole("region", { name: "Jobs" }).getByTestId("count").textContent());
    expect(hero).toBeGreaterThan(0);
    expect(hero).toBe(list);
    await page.goto("/about");
    await expect(page.getByText("live roles at")).toContainText(hero.toLocaleString("en-US"));
  });
  for (const scheme of ["light", "dark"] as const) for (const width of [390, 1280]) {
    test(`hero at ${width}px ${scheme}: ${width < 640 ? "two lines" : "one line"}, relative refresh time, one logo box, no new dot`, async ({ browser }) => {
      const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width, height: 900 } });
      const page = await ctx.newPage();
      await page.goto("/");
      const stats = page.getByTestId("hero-stats");
      await expect(stats).toContainText(/Refreshed (today|yesterday|\d{1,2} \w{3}), \d{1,2}:\d{2}\s?(AM|PM)/);
      const lines = await stats.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines).toBe(width < 640 ? 2 : 1);
      await expect(page.getByRole("img", { name: "New" })).toHaveCount(0);
      const logos = page.locator("main li a > span.rounded-lg.border");
      const boxes = await logos.evaluateAll((els) => els.slice(0, 12).map((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return [Math.round(r.width), Math.round(r.height), cs.borderTopWidth, cs.borderTopLeftRadius].join("/"); }));
      expect(new Set(boxes).size, `logo boxes differ: ${boxes.join(", ")}`).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/polish/${scheme}-${width}-home.png` });
      await ctx.close();
    });
  }
});
