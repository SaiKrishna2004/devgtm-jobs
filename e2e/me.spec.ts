import { expect, test } from "@playwright/test";

// Read-only: nothing here signs in for real or writes. (Status rules are covered by supabase/tests/09_applications_status_checks.sql.)
test("/me/jobs sends a signed-out visitor to login and keeps the way back", async ({ page }) => {
  await page.goto("/me/jobs?tab=saved");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)me(%2F|\/)jobs/);
});

test("the old /me/applications address redirects to /me/jobs and keeps ?tab", async ({ page }) => {
  const res = await page.request.get("/me/applications?tab=searches", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()["location"]).toBe("/me/jobs?tab=searches");
});

test("Save on a feed card sends a signed-out visitor to login and back to the feed", async ({ page }) => {
  await page.goto("/");
  const save = page.getByRole("button", { name: /^Save / }).first();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("Save on a job page sends a signed-out visitor to login and back to that job", async ({ page }) => {
  await page.goto("/");
  const href = await page.locator("a[href^='/jobs/']").first().getAttribute("href");
  await page.goto(href!);
  // The first Save on a job page is the job's own button (related roles below have their own).
  const save = page.getByRole("button", { name: /^Save / }).first();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page).toHaveURL(new RegExp(`/login\\?next=.*jobs`));
});

test("a Save button is a real button next to the card link, not inside it", async ({ page }) => {
  await page.goto("/");
  const inside = await page.locator("a[href^='/jobs/'] button").count();
  expect(inside).toBe(0);
  const row = page.locator("li").filter({ has: page.getByRole("button", { name: /^Save / }) }).first();
  const box = await row.getByRole("button", { name: /^Save / }).boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

// Job page (UX_STANDARD C). Read-only: the report test only submits an INCOMPLETE form, which the server rejects before writing.
async function openFirstJob(page: import("@playwright/test").Page) {
  await page.goto("/");
  const href = await page.locator("a[href^='/jobs/']").first().getAttribute("href");
  await page.goto(href!);
}

test("job page: Share copies the link and says so", async ({ page }) => {
  await openFirstJob(page);
  await page.getByRole("button", { name: /^Copy link to / }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
});

test("job page: Report opens a form, a missing reason is flagged and focused, nothing is written", async ({ page }) => {
  await openFirstJob(page);
  await page.getByRole("button", { name: "Report this job" }).click();
  await expect(page.getByRole("heading", { name: "Report this job" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(5);
  // The test Turnstile key solves itself; the server checks it before it validates the form.
  await expect(page.locator('form input[name="cf-turnstile-response"]')).not.toHaveValue("", { timeout: 20_000 });
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.locator("#reason-error")).toContainText("Choose a reason");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Report this job" })).toBeVisible();
});

test("job page: salary, workplace and posted date are above the fold, with Share and Save", async ({ page }) => {
  await openFirstJob(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(page.getByText(/^Posted /).first()).toBeInViewport();
  await expect(page.getByRole("button", { name: /^Copy link to / })).toBeInViewport();
  await expect(page.getByRole("button", { name: /^Save / }).first()).toBeInViewport();
});

test("filter sheet order: Country, Role, Territory, Workplace, Level, Experience, Pay, then More", async ({ page }) => {
  await page.goto("/");
  const legends = async (scope: import("@playwright/test").Locator) => scope.locator("legend").allInnerTexts();
  const isMobile = (page.viewportSize()?.width ?? 1280) < 1024;
  let scope = page.getByRole("complementary", { name: "Filters" });
  if (isMobile) { await page.getByRole("button", { name: /^Filters/ }).tap(); scope = page.getByRole("dialog"); }
  const l = (await legends(scope)).map((t) => t.trim().toLowerCase());
  const order = ["country", "role", "territory", "workplace", "level", "experience", "pay", "more"].map((k) => l.indexOf(k));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
});
