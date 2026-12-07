import { expect, test, type Page, type Browser } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { requireWrites } from "./writes";

/**
 * Admin console v2 (FIX_QUEUE 39), end to end as a throwaway admin: overview, bulk review with canned reasons, jobs close/reopen (and an
 * admin-closed job staying closed when "the ingest" touches it), users (suspend, make/remove admin), blocklist, and the Reo banner click log.
 * WRITES to the real project (throwaway users, one company, three roles; all deleted afterwards), so opt-in only. Needs migration 0025 applied.
 * Screenshots (light and dark, 390 and 1280 px) go to test-results/admin-v2/ for the design critic.
 */
requireWrites();
try { process.loadEnvFile(".env.local"); } catch { /* env may already be set (CI) */ }

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const adminEmail = `e2e-adm2-${stamp}@gmail.com`;
const memberEmail = `e2e-mem2-${stamp}@gmail.com`;
const t0 = new Date().toISOString();
let adminId = "", memberId = "", companyId = "";
const jobIds: Record<string, string> = {};
const TITLES = { p1: `E2E Review One ${stamp}`, p2: `E2E Review Two ${stamp}`, live: `E2E Live Role ${stamp}` };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  for (const [email, name, admin] of [[adminEmail, "Ada Admin", true], [memberEmail, "Max Member", false]] as const) {
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) throw new Error("could not create a test user");
    await db.from("profiles").update({ full_name: name, onboarded_at: new Date().toISOString(), intent: "hirer", ...(admin ? { role: "admin" } : {}) }).eq("id", data.user.id);
    if (admin) adminId = data.user.id; else memberId = data.user.id;
  }
  const co = await db.from("companies").insert({ slug: `e2e-adm2-${stamp}`, name: `E2E Admin Co ${stamp}`, domain: `e2e-adm2-${stamp}.dev`, ats: "direct", devtool_verified: true, created_by: memberId }).select("id").single();
  if (co.error) throw new Error("could not create the test company: " + co.error.message);
  companyId = co.data.id;
  for (const [k, title, status] of [["p1", TITLES.p1, "pending"], ["p2", TITLES.p2, "pending"], ["live", TITLES.live, "live"]] as const) {
    const j = await db.from("jobs").insert({ company_id: companyId, source: "direct", external_id: `e2e-${k}-${stamp}`, title, role_family: "sales", workplace: "remote", status, posted_by: memberId, description_html: "<p>A throwaway role used by the admin end-to-end test.</p>" }).select("id").single();
    if (j.error) throw new Error("could not create a test role: " + j.error.message);
    jobIds[k] = j.data.id;
  }
});

test.afterAll(async () => {
  await db.from("banner_clicks").delete().gte("created_at", t0).eq("placement", "header");
  await db.from("admin_actions").delete().in("admin_id", [adminId, memberId].filter(Boolean));   // the audit FK is restrictive on purpose
  await db.from("email_suppression").delete().like("email", `%${stamp}%`);
  if (companyId) await db.from("companies").delete().eq("id", companyId);                       // cascades to its roles
  for (const id of [adminId, memberId]) if (id) await db.auth.admin.deleteUser(id);
});

async function signIn(page: Page, email: string, next: string) {
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error("could not make a sign-in link");
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const noLoadError = (page: Page) => expect(page.getByText("We couldn’t load")).toHaveCount(0);

test("screenshots: every new tab, light and dark, 390 and 1280 px, no overflow, no load error", async ({ browser }: { browser: Browser }) => {
  test.setTimeout(240_000);
  for (const scheme of ["light", "dark"] as const) for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    await signIn(page, adminEmail, "/admin");
    for (const tab of ["overview", "review", "jobs", "users", "blocklist", "audit"]) {
      await page.goto(`/admin?tab=${tab}`);
      await expect(page.getByRole("heading", { name: "Admin", level: 1 })).toBeVisible();
      if (scheme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
      if (tab === "overview") await expect(page.getByRole("heading", { name: "Reo banner clicks" })).toBeVisible();
      if (tab === "review") await expect(page.getByText(TITLES.p1)).toBeVisible();
      await noLoadError(page);
      expect(await noOverflow(page), `${tab} at ${width}px ${scheme}: horizontal overflow`).toBe(true);
      await page.screenshot({ path: `test-results/admin-v2/${scheme}-${width}-${tab}.png`, fullPage: true });
    }
    await ctx.close();
  }
});

test("overview: the numbers and the four Reo placements are there", async ({ page }) => {
  await signIn(page, adminEmail, "/admin");
  await expect(page).toHaveURL(/\/admin/);
  for (const label of ["Live roles", "Waiting for review", "Open reports", "Failing boards", "Applications this week", "Apply clicks this week", "Sign-ups this week", "Last ingest"]) await expect(page.getByText(label, { exact: true })).toBeVisible();
  const table = page.getByRole("table", { name: "Reo banner clicks by placement" });
  for (const p of ["Header", "Inline, in the feed", "My jobs", "About page"]) await expect(table.getByRole("rowheader", { name: p })).toBeVisible();
  await expect(page.getByText(/^Oldest /)).toBeVisible();
});

test("review: bulk reject needs a reason, takes a canned one, rejects every selected role and audits each", async ({ page }) => {
  await signIn(page, adminEmail, "/admin");
  await page.goto("/admin?tab=review");
  await expect(page.getByText(TITLES.p1)).toBeVisible();
  await expect(page.getByText(/First role from this poster|Poster history/).first()).toBeVisible();
  await page.getByRole("checkbox", { name: `Select ${TITLES.p1}` }).check();
  await page.getByRole("checkbox", { name: `Select ${TITLES.p2}` }).check();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Reject selected" }).click();
  const dlg = page.getByRole("alertdialog");
  await expect(dlg.getByRole("radio", { name: "Not a GTM role" })).toBeVisible();
  await dlg.getByRole("button", { name: "Reject 2" }).click();
  await expect(dlg.getByText(/Pick a reason or write one/)).toBeVisible();            // nothing chosen: the dialog stays open
  expect((await db.from("jobs").select("status").eq("id", jobIds.p1).single()).data?.status).toBe("pending");
  await dlg.getByRole("radio", { name: "Not a GTM role" }).click();
  await dlg.getByLabel(/Add detail/).fill("e2e check");
  await dlg.getByRole("button", { name: "Reject 2" }).click();
  await expect(page.getByText("2 rejected")).toBeVisible();
  for (const k of ["p1", "p2"]) {
    const r = await db.from("jobs").select("status, rejection_reason").eq("id", jobIds[k]).single();
    expect(r.data).toEqual({ status: "rejected", rejection_reason: "Not a GTM role: e2e check" });
  }
  const log = await db.from("admin_actions").select("id").eq("action", "reject_job").eq("admin_id", adminId).in("target_id", [jobIds.p1, jobIds.p2]);
  expect(log.data?.length).toBe(2);
});

test("jobs: close with a reason, the ingest cannot reopen it, reopen with a reason", async ({ page }) => {
  await signIn(page, adminEmail, "/admin");
  await page.goto(`/admin?tab=jobs&q=${encodeURIComponent(TITLES.live)}`);
  const row = page.getByRole("listitem").filter({ hasText: TITLES.live });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /^Close/ }).click();
  const dlg = page.getByRole("alertdialog");
  await dlg.getByRole("button", { name: "Close role" }).click();
  await expect(dlg.getByText("A reason is required.")).toBeVisible();
  await dlg.getByLabel(/Reason/).fill("e2e: contractor listing");
  await dlg.getByRole("button", { name: "Close role" }).click();
  await expect(row.getByText("closed by admin")).toBeVisible();
  expect((await db.from("jobs").select("status, closed_by_admin").eq("id", jobIds.live).single()).data).toEqual({ status: "closed", closed_by_admin: true });
  // What the daily ingest does when the company still lists the role:
  await db.from("jobs").update({ status: "live", closed_at: null, last_verified_at: new Date().toISOString() }).eq("id", jobIds.live);
  expect((await db.from("jobs").select("status").eq("id", jobIds.live).single()).data?.status).toBe("closed");
  await page.reload();
  await row.getByRole("button", { name: /^Reopen/ }).click();
  await dlg.getByLabel(/Reason/).fill("e2e: checked with the company");
  await dlg.getByRole("button", { name: "Reopen role" }).click();
  await expect(row.getByText("live", { exact: true })).toBeVisible();
  expect((await db.from("jobs").select("status, closed_by_admin").eq("id", jobIds.live).single()).data).toEqual({ status: "live", closed_by_admin: false });
});

test("users: you cannot act on yourself; suspend shows the notice to that user and the database refuses; unsuspend lifts it; make and remove admin", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page, adminEmail, "/admin");
  await page.goto(`/admin?tab=users&q=${encodeURIComponent(`-${stamp}@gmail.com`)}`);
  const me = page.getByRole("listitem").filter({ hasText: adminEmail });
  await expect(me.getByText("You", { exact: true })).toBeVisible();
  await expect(me.getByRole("button")).toHaveCount(0);
  const them = page.getByRole("listitem").filter({ hasText: memberEmail });
  await them.getByRole("button", { name: /^Suspend/ }).click();
  const dlg = page.getByRole("alertdialog");
  await dlg.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(dlg.getByText("A reason is required.")).toBeVisible();
  await dlg.getByLabel(/Reason/).fill("e2e: spam");
  await dlg.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(them.getByText("Suspended", { exact: true })).toBeVisible();

  // The suspended user: sees the notice, and the database refuses a write even straight from their own session.
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await signIn(p2, memberEmail, "/");
  await expect(p2.getByRole("status").filter({ hasText: "Your account is suspended" })).toBeVisible();
  await expect(p2.getByRole("status").filter({ hasText: "e2e: spam" })).toBeVisible();
  // ...and the database refuses a write from that user's own session, whatever our pages do.
  const { data: link } = await db.auth.admin.generateLink({ type: "magiclink", email: memberEmail });
  const asUser = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const ver = await asUser.auth.verifyOtp({ token_hash: link!.properties!.hashed_token, type: "magiclink" });
  expect(ver.error).toBeNull();
  const refused = await asUser.from("saved_searches").insert({ user_id: memberId, name: "x", params: {} });
  expect(refused.error?.message).toMatch(/account is suspended/i);
  const none = await db.from("saved_searches").select("id", { count: "exact", head: true }).eq("user_id", memberId);
  expect(none.count).toBe(0);
  await ctx.close();

  await them.getByRole("button", { name: /^Unsuspend/ }).click();
  await dlg.getByLabel(/Reason/).fill("e2e: appeal accepted");
  await dlg.getByRole("button", { name: "Unsuspend" }).click();
  await expect(them.getByText("Suspended", { exact: true })).toHaveCount(0);

  await them.getByRole("button", { name: /^Make admin/ }).click();
  await dlg.getByRole("button", { name: "Make admin" }).click();
  await expect(them.getByText("Admin", { exact: true })).toBeVisible();
  await them.getByRole("button", { name: /^Remove admin/ }).click();
  await dlg.getByRole("button", { name: "Remove admin" }).click();
  await expect(them.getByText("Admin", { exact: true })).toHaveCount(0);
});

test("blocklist: add an address, it cannot sign up, remove it, and each step is in the audit log", async ({ page }) => {
  const blocked = `blocked-${stamp}@e2e-block.dev`;
  await signIn(page, adminEmail, "/admin");
  await page.goto("/admin?tab=blocklist");
  await page.waitForLoadState("networkidle");   // the form is controlled: typing before hydration is lost
  await page.getByLabel(/Email or domain/).fill("nope");
  await expect(page.getByLabel(/Email or domain/)).toHaveValue("nope");
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByText(/Enter an email address \(a@b.com\) or a domain/)).toBeVisible();   // refused in the database, shown in plain words
  await page.getByLabel(/Email or domain/).fill(blocked.toUpperCase());
  await page.getByLabel(/Note/).fill("e2e");
  await page.getByRole("button", { name: "Block", exact: true }).click();
  const row = page.getByRole("listitem").filter({ hasText: blocked });
  await expect(row).toBeVisible();
  await expect(row.getByText("Address")).toBeVisible();
  const signup = await db.auth.admin.createUser({ email: blocked, email_confirm: true });
  expect(signup.error, "a blocked address must not be able to sign up").not.toBeNull();
  await row.getByRole("button", { name: /^Remove/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row).toHaveCount(0);
  const again = await db.auth.admin.createUser({ email: blocked, email_confirm: true });
  expect(again.error).toBeNull();
  if (again.data.user) await db.auth.admin.deleteUser(again.data.user.id);
  await page.goto("/admin?tab=audit");
  await expect(page.getByText("Blocked email or domain").first()).toBeVisible();
  await expect(page.getByText("Unblocked email or domain").first()).toBeVisible();
});

test("a click on a Reo link is counted on the server by placement", async ({ page }) => {
  await page.route("https://www.reo.dev/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Reo</title>" }));
  const count = async () => (await db.from("banner_clicks").select("id", { count: "exact", head: true }).eq("placement", "header").gte("created_at", t0)).count ?? 0;
  const before = await count();
  await page.goto("/about");
  const link = page.getByRole("link", { name: /Try Reo free/ }).first();
  await expect(link).toHaveAttribute("href", /utm_campaign=header/);
  const popup = page.waitForEvent("popup");
  await link.click();
  await (await popup).close();
  await expect.poll(count, { timeout: 15_000 }).toBe(before + 1);
});
