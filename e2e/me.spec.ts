import { expect, test } from "@playwright/test";

// Read-only: nothing here signs in for real or writes. (Status rules are covered by supabase/tests/09_applications_status_checks.sql.)
test("/me/applications sends a signed-out visitor to login and keeps the way back", async ({ page }) => {
  await page.goto("/me/applications?tab=saved");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)me(%2F|\/)applications/);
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
