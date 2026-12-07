import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { requireWrites } from "./writes";

/**
 * FIX_QUEUE 36 (a): an account with no name (made before the welcome step existed) gets a dismissible nudge and the menu says
 * "Your account" until a name is saved. WRITES (one throwaway user), so opt-in only.
 */
requireWrites();
try { process.loadEnvFile(".env.local"); } catch { /* env may already be set (CI) */ }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const email = `e2e-legacy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@gmail.com`;
let uid = "";

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw new Error("could not create the test user");
  uid = data.user.id;
  // Welcomed already but with no name: how accounts that predate the welcome step look.
  await admin.from("profiles").update({ full_name: null, onboarded_at: new Date().toISOString() }).eq("id", uid);
});
test.afterAll(async () => { if (uid) await admin.auth.admin.deleteUser(uid); });

async function signIn(page: import("@playwright/test").Page, next: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error("could not make a sign-in link");
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
}

test("no name: nudge shows, dismisses for the session, returns next session, and goes once a name is saved", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page, "/");
  const nudge = page.getByTestId("name-nudge");
  await expect(nudge).toContainText("Add your name to finish your profile");
  await expect(page.getByTestId("account-menu")).toHaveAttribute("aria-label", new RegExp(`^Account menu for ${email}`));
  await page.getByTestId("account-menu").click();
  await expect(page.getByTestId("account-identity")).toContainText("Your account");
  await page.keyboard.press("Escape");
  expect((await nudge.getByRole("link", { name: "Add name" }).boundingBox())!.height).toBeGreaterThanOrEqual(43.5);

  // Dismiss: gone for this session, even after a reload and a page change.
  await nudge.getByRole("button", { name: "Dismiss" }).click();
  await expect(nudge).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("account-menu")).toBeVisible();
  await expect(page.getByTestId("name-nudge")).toHaveCount(0);

  // A new session (fresh browser context) shows it again.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other, "/");
  await expect(other.getByTestId("name-nudge")).toBeVisible();
  // It links to /account and is not shown there. Saving a name removes it and updates the menu without a reload.
  await other.getByRole("link", { name: "Add name" }).click();
  await expect(other).toHaveURL(/\/account$/);
  await expect(other.getByTestId("name-nudge")).toHaveCount(0);
  await other.locator("#full_name").fill("Lee Legacy");
  await other.getByRole("button", { name: "Save profile" }).click();
  await expect(other.getByTestId("account-menu")).toHaveAttribute("aria-label", /^Account menu for Lee Legacy/);
  await other.goto("/");
  await expect(other.getByTestId("name-nudge")).toHaveCount(0);
  expect((await admin.from("profiles").select("full_name").eq("id", uid).single()).data?.full_name).toBe("Lee Legacy");
  await ctx.close();
});
