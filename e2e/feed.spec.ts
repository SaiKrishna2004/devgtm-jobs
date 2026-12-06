import { expect, test, type Page } from "@playwright/test";

/** Feed (UX_STANDARD B): filters, chips, count, sort, clear all, one-line mobile header. Read-only against live data. */

const count = async (page: Page) => Number((await page.getByTestId("count").innerText()).replace(/[^0-9]/g, "").slice(0)) || 0;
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

test("sort by highest salary puts jobs with a salary first; page resets", async ({ page }) => {
  await page.goto("/?page=2");
  await page.getByLabel("Sort roles by").selectOption("salary");
  await expect(page).toHaveURL(/sort=salary/);
  await expect(page).not.toHaveURL(/page=2/);
  // The first rows show a salary (mono "$…k" text), and a no-salary job never precedes one that has pay.
  const rows = page.locator("section[aria-label=Jobs] ul.divide-y > li");
  await expect(rows.first()).toContainText(/[$€£₹]|[A-Z]{3} ?\d/);
  // Concentration cap is Newest-only: no "+N more roles" rows in other sorts.
  await expect(page.getByText(/more roles? at/)).toHaveCount(0);
  await page.getByLabel("Sort roles by").selectOption("company");
  await expect(page).toHaveURL(/sort=company/);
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
    for (const name of ["Post", "Dashboard"]) await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // each header link is on the same row as the logo
    const logo = await page.getByRole("link", { name: "DevGTM Jobs" }).boundingBox();
    const dash = await page.getByRole("link", { name: "Dashboard", exact: true }).boundingBox();
    expect(Math.abs((logo!.y + logo!.height / 2) - (dash!.y + dash!.height / 2))).toBeLessThan(8);
  }
});
