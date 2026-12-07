import { expect, test } from "@playwright/test";

/** Launch readiness (FIX_QUEUE 24): pages, sitemap, robots, link previews, admin redirect. Read-only. */

test("about and privacy exist and say the important things", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1, name: "About DevGTM Jobs" })).toBeVisible();
  await expect(page.getByText("How we keep it accurate")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "own careers page" })).toHaveCount(1);
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByText(/180 days/)).toBeVisible();
  await expect(page.getByRole("link", { name: "About", exact: true }).first()).toBeVisible();
});

test("footer links to About and Privacy", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Footer" });
  await expect(footer.getByRole("link", { name: "About" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Privacy" })).toBeVisible();
});

test("robots.txt allows the board and blocks private areas", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toMatch(/Allow: \//);
  for (const p of ["/admin", "/dashboard", "/me", "/api"]) expect(body).toContain(`Disallow: ${p}`);
  expect(body).toMatch(/Sitemap: .*\/sitemap\.xml/);
});

test("sitemap lists home, about, privacy and live jobs", async ({ request }) => {
  const res = await request.get("/sitemap.xml");
  expect(res.status()).toBe(200);
  const xml = await res.text();
  expect(xml).toMatch(/<loc>[^<]*\/about<\/loc>/);
  expect(xml).toMatch(/<loc>[^<]*\/privacy<\/loc>/);
  expect((xml.match(/\/jobs\//g) ?? []).length).toBeGreaterThan(100);
});

test("home and a job page carry og:image and a large twitter card", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  const img = await page.locator('meta[property="og:image"]').getAttribute("content");
  const r = await request.get(new URL(img!).pathname);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("image/png");

  const href = await page.locator("section[aria-label=Jobs] ul.divide-y a[href^='/jobs/']").first().getAttribute("href");
  await page.goto(href!);
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /.+ at .+/);
  const jobImg = await page.locator('meta[property="og:image"]').getAttribute("content");
  const jr = await request.get(new URL(jobImg!).pathname);
  expect(jr.status()).toBe(200);
  expect(jr.headers()["content-type"]).toContain("image/png");
});

test("signed-out /admin is a real 307 to /login, not a 200 shell", async ({ request }) => {
  const res = await request.get("/admin", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()["location"]).toMatch(/\/login\?next=\/admin/);
  const tab = await request.get("/admin?tab=ingest", { maxRedirects: 0 });
  expect(tab.status()).toBe(307);
});

test("the feed loads no third-party images (logos are ours or initials)", async ({ page }) => {
  const hosts = new Set<string>();
  page.on("request", (r) => { if (r.resourceType() === "image") hosts.add(new URL(r.url()).host); });
  await page.goto("/");
  await expect(page.getByTestId("count")).toBeVisible();
  await page.waitForLoadState("networkidle");
  for (const h of hosts) expect(h).not.toMatch(/google\.com|gstatic\.com/);
});
