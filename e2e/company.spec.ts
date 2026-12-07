import { expect, test } from "@playwright/test";

const num = (s: string | null) => Number((s ?? "").replace(/[^\d]/g, ""));

test("company page: header, all live roles, links from cards, real 404, sitemap", async ({ page, request }) => {
  await page.goto("/");
  const first = page.getByRole("region", { name: "Jobs" }).locator("li").first();
  const companyLink = first.locator("a[href^='/companies/']").last();
  const href = (await companyLink.getAttribute("href"))!;
  expect(href).toMatch(/^\/companies\/[a-z0-9-]+$/);
  await companyLink.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const total = num(await page.getByTestId("company-count").textContent());
  expect(total).toBeGreaterThan(0);
  // the list is the whole company: the same number as the home feed filtered to it, with no per-company cap
  const slug = href.split("/").pop()!;
  await page.goto(`/?company=${slug}`);
  expect(num(await page.getByRole("region", { name: "Jobs" }).getByTestId("count").textContent())).toBe(total);
  await page.goto(href);
  await expect(page.getByRole("region", { name: "Jobs" }).locator("li").first()).toBeVisible();
  // sort and date controls stay on the company page
  await page.getByLabel("Date posted").selectOption("30d");
  await expect(page).toHaveURL(new RegExp(`${href}\\?posted=30d`));

  expect((await request.get("/companies/definitely-not-a-company")).status()).toBe(404);
  expect((await request.get("/companies/..%2F..%2Fetc")).status()).toBe(404);
  const map = await (await request.get("/sitemap.xml")).text();
  expect(map).toContain(`/companies/${slug}`);
});

test("job page: more roles at the company and similar roles, no duplicates of the current role", async ({ page }) => {
  await page.goto("/");
  const href = (await page.getByRole("region", { name: "Jobs" }).locator("li a[href^='/jobs/']").first().getAttribute("href"))!;
  await page.goto(href);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const ids = await page.locator("main li a[href^='/jobs/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(ids).not.toContain(href);
  expect(new Set(ids).size).toBe(ids.length);
  const more = page.getByTestId("more-at-company");
  if (await more.count()) expect(await more.locator("li").count()).toBeLessThanOrEqual(4);
  const sim = page.getByTestId("similar-roles");
  if (await sim.count()) expect(await sim.locator("li").count()).toBeLessThanOrEqual(4);
  // the company name and logo in the page both go to the company page
  expect(await page.locator("a[href^='/companies/']").count()).toBeGreaterThanOrEqual(2);
});

test("empty state: at most 3 broadeners, each with a count, and one click brings roles back", async ({ page }) => {
  await page.goto("/?q=zzzzqqqq&posted=24h");
  await expect(page.getByText(/No roles match/)).toBeVisible();
  // dropping the date would not help (the search matches nothing), but clearing the search would: only that is offered
  await expect(page.getByTestId("broadeners").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("broadeners")).toContainText("Clear search");
  // a real empty result where widening helps: a narrow date window plus a very high pay floor
  await page.goto("/?minpay=500&posted=24h&country=Germany");
  await expect(page.getByText("No roles match")).toBeVisible();
  const items = page.getByTestId("broadeners").locator("li a");
  const n = await items.count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(3);
  for (let i = 0; i < n; i++) await expect(items.nth(i)).toContainText(/\(\d[\d,]*\)/);
  await items.first().click();
  await expect(page.getByRole("region", { name: "Jobs" }).getByTestId("count")).toBeVisible();
  await expect(page.getByRole("region", { name: "Jobs" }).locator("li").first()).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) for (const width of [390, 1280]) {
  test(`company and job pages at ${width}px ${scheme}: no overflow`, async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/companies/cloudflare");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/v11/${scheme}-${width}-company.png` });
    const job = (await page.locator("main li a[href^='/jobs/']").first().getAttribute("href"))!;
    await page.goto(job);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/v11/${scheme}-${width}-job.png`, fullPage: true });
    await page.goto("/?minpay=500&posted=24h&country=Germany");
    await page.screenshot({ path: `test-results/v11/${scheme}-${width}-empty.png` });
    await ctx.close();
  });
}
