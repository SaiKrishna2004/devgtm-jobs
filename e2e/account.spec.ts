import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { requireWrites } from "./writes";

/**
 * Account basics (FIX_QUEUE 34), end to end, against the real project. WRITES, so opt-in only (npm run test:e2e:write):
 * a throwaway user (and a second one, to prove the export never includes someone else's data) and a throwaway company and role.
 * Everything is removed afterwards, including when the test fails halfway.
 *
 * Flow: new user -> /welcome -> default resume saved -> Apply with name, email and resume prefilled -> download my data -> delete account
 * -> the user, the profile and the resume are gone; the application the employer already received stays, detached from the account.
 */
requireWrites();
try { process.loadEnvFile(".env.local"); } catch { /* env may already be set (CI) */ }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const emailA = `e2e-acct-a-${stamp}@gmail.com`;
const emailB = `e2e-acct-b-${stamp}@gmail.com`;
const NAME_A = "Ada E2E Lovelace";
const NAME_B = "Bea Other Person";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
let a = "", b = "", companyId = "", jobId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const mk = async (email: string) => {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) throw new Error("could not create a test user");
    return data.user.id;
  };
  a = await mk(emailA);
  b = await mk(emailB);
  // User B is fully onboarded, with data of their own that must never show up in A's export.
  await admin.from("profiles").update({ full_name: NAME_B, onboarded_at: new Date().toISOString() }).eq("id", b);
  await admin.from("saved_searches").insert({ user_id: b, name: "B private search", params: { family: "sales" } });
  const co = await admin.from("companies").insert({ slug: `e2e-acct-${stamp}`, name: `E2E Account Co ${stamp}`, domain: `e2e-acct-${stamp}.dev`, devtool_verified: true }).select("id").single();
  if (co.error) throw new Error("could not create the test company");
  companyId = co.data.id;
  const job = await admin.from("jobs").insert({
    company_id: companyId, source: "direct", external_id: `e2e-acct-${stamp}`, title: "E2E Account Test Role", role_family: "sales", workplace: "remote",
    location: "Remote", description_html: "<p>Throwaway role for an automated test.</p>", status: "live", posted_at: new Date().toISOString(),
  }).select("id").single();
  if (job.error) throw new Error("could not create the test role: " + job.error.message);
  jobId = job.data.id;
});

test.afterAll(async () => {
  // Everything the test could have left behind, whatever state it stopped in.
  const apps = await admin.from("applications").select("id, resume_path").eq("job_id", jobId || "00000000-0000-0000-0000-000000000000");
  const paths = (apps.data ?? []).map((r) => r.resume_path).filter(Boolean) as string[];
  if (paths.length) await admin.storage.from("resumes").remove(paths);
  if (jobId) await admin.from("applications").delete().eq("job_id", jobId);
  if (jobId) await admin.from("jobs").delete().eq("id", jobId);
  if (companyId) await admin.from("companies").delete().eq("id", companyId);
  for (const id of [a, b]) {
    if (!id) continue;
    const files = await admin.storage.from("profile-resumes").list(id);
    if (files.data?.length) await admin.storage.from("profile-resumes").remove(files.data.map((f) => `${id}/${f.name}`));
    await admin.auth.admin.deleteUser(id);
  }
  if (a) await admin.from("account_audit").delete().eq("subject_id", a);
});

async function signIn(page: Page, email: string, next: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error("could not make a sign-in link");
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
}

test("new user: welcome, profile, default resume, apply prefilled, export, delete", async ({ page }) => {
  test.setTimeout(180_000);

  // 1. First sign-in lands on the welcome page, then carries on to where they were going.
  await signIn(page, emailA, "/account");
  await expect(page).toHaveURL(/\/welcome\?next=(%2F|\/)account/);
  await expect(page.getByRole("heading", { name: "Welcome to DevGTM Jobs" })).toBeVisible();
  // The name is required: an empty form says so and does not move on.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#full_name-error")).toContainText("Enter your name");
  await expect(page).toHaveURL(/\/welcome/);
  // A bad LinkedIn link is refused with a message.
  await page.locator("#full_name").fill(NAME_A);
  await page.locator("#linkedin_url").fill("https://linkedin.com.evil.com/in/x");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#linkedin_url-error")).toContainText("linkedin.com");
  // Hirer note appears when "Hire" is chosen. Then back to a seeker.
  await page.getByLabel("Hire", { exact: true }).check();
  await expect(page.getByTestId("hirer-note")).toBeVisible();
  await page.getByLabel("Find a job").check();
  await page.locator("#linkedin_url").fill("https://www.linkedin.com/in/ada-e2e");
  await page.locator("#headline").fill("Senior Account Executive");
  await page.locator("#country").selectOption("United Kingdom");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/account$/);

  // 2. The menu shows who they are, and Sign out is one tap away.
  await page.getByRole("button", { name: new RegExp(`^Account menu for ${NAME_A}`) }).click();
  await expect(page.getByTestId("account-identity")).toContainText(NAME_A);
  await expect(page.getByTestId("account-identity")).toContainText(emailA);
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");
  const profile = await admin.from("profiles").select("full_name, intent, headline, country, linkedin_url, onboarded_at").eq("id", a).single();
  expect(profile.data).toMatchObject({ full_name: NAME_A, intent: "seeker", headline: "Senior Account Executive", country: "United Kingdom", linkedin_url: "https://www.linkedin.com/in/ada-e2e" });
  expect(profile.data?.onboarded_at).toBeTruthy();

  // 3. Welcomed once: signing in again does not ask again.
  const again = await page.context().newPage();
  await signIn(again, emailA, "/account");
  await expect(again).toHaveURL(/\/account$/);
  await again.close();

  // 4. Default resume: a non-PDF is refused, a PDF is saved in the user's own folder.
  await page.locator("#resume").setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("just some text, not a pdf") });
  await page.getByRole("button", { name: "Save resume" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "isn't a PDF" })).toBeVisible();
  await page.locator("#resume").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByRole("button", { name: "Save resume" }).click();
  await expect(page.getByText("A resume is saved.")).toBeVisible();
  const stored = await admin.storage.from("profile-resumes").list(a);
  expect(stored.data?.map((f) => f.name)).toEqual(["resume.pdf"]);

  // 5. Apply: name, email and LinkedIn are prefilled and the saved resume is selected.
  await page.goto(`/jobs/${jobId}-e2e-account-test-role`);
  await expect(page.locator("#a-name")).toHaveValue(NAME_A);
  await expect(page.locator("#a-email")).toHaveValue(emailA);
  await expect(page.locator("#a-li")).toHaveValue("https://www.linkedin.com/in/ada-e2e");
  await expect(page.getByLabel("Use my saved resume (resume.pdf)")).toBeChecked();
  await expect(page.locator("#a-cv")).toHaveCount(0);
  await expect(page.locator('form input[name="cf-turnstile-response"]')).not.toHaveValue("", { timeout: 20_000 });
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("Application sent.")).toBeVisible({ timeout: 20_000 });
  const app = await admin.from("applications").select("id, applicant_user_id, name, email, resume_path").eq("job_id", jobId).single();
  expect(app.data).toMatchObject({ applicant_user_id: a, name: NAME_A, email: emailA });
  const copied = await admin.storage.from("resumes").download(app.data!.resume_path!);
  expect(copied.error).toBeNull();

  // 6. Download my data: own rows only. B's data must not be in it.
  await page.goto("/account");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await dl;
  const json = readFileSync((await download.path())!, "utf8");
  const data = JSON.parse(json);
  expect(data.account.email).toBe(emailA);
  expect(data.profile.full_name).toBe(NAME_A);
  expect(data.applications_sent_here).toHaveLength(1);
  expect(json).not.toContain(NAME_B);
  expect(json).not.toContain("B private search");
  expect(json).not.toContain(emailB);
  expect(json).not.toContain("resume_path");

  // 7. Delete: the button stays off until the exact phrase is typed.
  await page.getByRole("button", { name: "Delete my account…" }).click();
  const dialog = page.getByRole("alertdialog");
  const confirmBtn = dialog.getByRole("button", { name: "Delete my account" });
  await expect(confirmBtn).toBeDisabled();
  await dialog.getByPlaceholder("delete my account").fill("delete my");
  await expect(confirmBtn).toBeDisabled();
  await dialog.getByPlaceholder("delete my account").fill("delete my account");
  await expect(confirmBtn).toBeEnabled();
  await confirmBtn.click();
  await expect(page).toHaveURL(/\/\?account=deleted|\/$/, { timeout: 30_000 });
  await expect(page.getByText("Your account was deleted")).toBeVisible();

  // 8. Really gone: the user, the profile, the saved resume. The employer's application stays, detached. B is untouched. An audit row exists.
  const gone = await admin.auth.admin.getUserById(a);
  expect(gone.data.user).toBeNull();
  expect((await admin.from("profiles").select("id").eq("id", a)).data).toEqual([]);
  expect((await admin.storage.from("profile-resumes").list(a)).data).toEqual([]);
  const kept = await admin.from("applications").select("applicant_user_id, email").eq("job_id", jobId).single();
  expect(kept.data).toMatchObject({ applicant_user_id: null, email: emailA });
  expect((await admin.auth.admin.getUserById(b)).data.user?.id).toBe(b);
  expect((await admin.from("saved_searches").select("id").eq("user_id", b)).data).toHaveLength(1);
  const audit = await admin.from("account_audit").select("event, detail").eq("subject_id", a);
  expect(audit.data).toHaveLength(1);
  expect(audit.data![0]).toMatchObject({ event: "account_deleted", detail: { resumes_removed: 1 } });
  expect(JSON.stringify(audit.data)).not.toContain(emailA);
  expect(JSON.stringify(audit.data)).not.toContain(NAME_A);

  // 9. The old session is dead: /account sends them to sign in.
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=/);
});
