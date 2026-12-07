import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { requireWrites } from "./writes";

/**
 * UX_STANDARD F2: "Every signed-in page shows who you are and offers Sign out in one tap." Checked for each kind of person
 * (new user, seeker, hirer, admin) at 360, 390 and 1280 px, on every signed-in page. WRITES (four throwaway users), so opt-in only.
 * Signed-out and fake-session header checks live in header.spec.ts and run without writes. Screenshots go to test-results/account-matrix/.
 */
requireWrites();
try { process.loadEnvFile(".env.local"); } catch { /* env may already be set (CI) */ }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
type Kind = "new" | "seeker" | "hirer" | "admin";
const KINDS: Kind[] = ["new", "seeker", "hirer", "admin"];
const ids: Partial<Record<Kind, string>> = {};
const email = (k: Kind) => `e2e-matrix-${k}-${stamp}@gmail.com`;
const NAMES: Record<Kind, string> = { new: "Nia New", seeker: "Sam Seeker", hirer: "Hana Hirer", admin: "Ari Admin" };

test.beforeAll(async () => {
  for (const k of KINDS) {
    const { data, error } = await admin.auth.admin.createUser({ email: email(k), email_confirm: true });
    if (error || !data.user) throw new Error("could not create a test user");
    ids[k] = data.user.id;
    if (k === "new") continue; // never welcomed: the first sign-in must go through /welcome
    await admin.from("profiles").update({
      full_name: NAMES[k], onboarded_at: new Date().toISOString(),
      intent: k === "hirer" ? "hirer" : "seeker", ...(k === "admin" ? { role: "admin" } : {}),
    }).eq("id", data.user.id);
  }
});
test.afterAll(async () => { for (const id of Object.values(ids)) if (id) await admin.auth.admin.deleteUser(id); });

async function signIn(page: Page, k: Kind, next: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: email(k) });
  if (error || !data.properties?.hashed_token) throw new Error("could not make a sign-in link");
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
}

const PAGES: Record<Kind, string[]> = {
  new: ["/welcome"],
  seeker: ["/", "/account", "/me/jobs", "/me/jobs?tab=searches", "/post", "/about", "/privacy"],
  hirer: ["/", "/account", "/dashboard", "/post", "/me/jobs"],
  admin: ["/", "/account", "/admin", "/dashboard", "/me/jobs"],
};

for (const scheme of ["light", "dark"] as const) for (const width of [360, 390, 1280]) {
  test.describe(`${scheme}`, () => {
  test.use({ colorScheme: scheme });
  for (const kind of KINDS) {
    test(`${kind} at ${width}px, ${scheme}: account menu, identity and Sign out on every signed-in page, no overflow`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height: 860 });
      await signIn(page, kind, PAGES[kind][0]);
      if (kind === "new") await expect(page).toHaveURL(/\/welcome/);
      const label = kind === "new" ? email(kind) : NAMES[kind];
      for (const path of PAGES[kind]) {
        await page.goto(path);
        if (scheme === "dark") await expect(page.locator("html")).toHaveClass(/dark/); // the screenshots really are dark
        const btn = page.getByRole("button", { name: new RegExp(`^Account menu for ${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });
        await expect(btn, `${path}: account menu`).toBeVisible();
        const box = (await btn.boundingBox())!;
        expect(box.width, `${path}: avatar width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${path}: avatar height`).toBeGreaterThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path}: horizontal overflow`).toBe(true);
        if (path === PAGES[kind][1] || kind === "new") await page.screenshot({ path: `test-results/account-matrix/${scheme}-${kind}-${width}-${path.replace(/\W+/g, "_")}-page.png`, fullPage: true });
        await btn.click();
        await expect(page.getByTestId("account-identity")).toContainText(label.includes("@") ? label : NAMES[kind]);
        await expect(page.getByRole("menuitem", { name: "Sign out" }), `${path}: Sign out`).toBeVisible();
        await expect(page.getByRole("menuitem", { name: "Account" })).toBeVisible();
        // Role-specific entries.
        const dash = page.getByRole("menuitem", { name: "Dashboard" });
        if (kind === "hirer" || kind === "admin") await expect(dash).toBeVisible(); else await expect(dash).toHaveCount(0);
        const adminItem = page.getByRole("menuitem", { name: /^Admin/ });
        if (kind === "admin") await expect(adminItem).toBeVisible(); else await expect(adminItem).toHaveCount(0);
        await page.waitForTimeout(400); // let the open animation finish so the shot shows the settled menu
        if (path === PAGES[kind][1] || kind === "new") await page.screenshot({ path: `test-results/account-matrix/${scheme}-${kind}-${width}-${path.replace(/\W+/g, "_")}-menu.png` });
        await page.keyboard.press("Escape");
      }
      // Sign out in one tap from the menu ends signed out, on the home page.
      await page.goto(PAGES[kind][0]);
      await page.getByRole("button", { name: /^Account menu for/ }).click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: /Sign in/ })).toBeVisible();
      await page.goto("/account");
      await expect(page).toHaveURL(/\/login\?next=/);
    });
  }
  });
}
