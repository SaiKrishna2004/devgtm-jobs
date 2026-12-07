import { expect, test } from "@playwright/test";

// Read-only: nothing here signs in or writes. (Admin-only behaviour is covered by supabase/tests/08_admin_checks.sql.)
test("/admin sends a signed-out visitor to the login page and keeps the way back", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)admin/);
  await expect(page.getByRole("heading", { name: "Sign in or sign up" })).toBeVisible();
});

test("every admin tab redirects a signed-out visitor and shows no admin content", async ({ page }) => {
  for (const tab of ["overview", "review", "reports", "jobs", "users", "blocklist", "ingest", "boards", "companies", "audit"]) {
    await page.goto(`/admin?tab=${tab}`);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("Audit log")).toHaveCount(0);
  }
});

test("the header shows no Admin link to a signed-out visitor", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Admin/ })).toHaveCount(0);
});
