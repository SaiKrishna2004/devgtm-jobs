import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Regression: on mobile Safari, Publish did nothing after Preview (React 19 reset the form, selects came back
 * empty, and native validation blocked the submit). Runs on an iPhone WebKit viewport as a throwaway Gmail-style user.
 * Nothing is written: the publish request is captured and aborted before it reaches the server.
 */
try { process.loadEnvFile(".env.local"); } catch { /* env may already be set (CI) */ }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const email = `e2e-${Date.now()}@gmail.com`;
let userId = "";

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw new Error("could not create the test user");
  userId = data.user.id;
});
test.afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

async function signIn(page: Page) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error("could not make a sign-in link");
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=/post`);
  await expect(page.getByRole("heading", { name: "Post a GTM role" })).toBeVisible();
}

async function fill(page: Page) {
  await page.getByLabel("Name", { exact: true }).fill("E2E Test Co");
  await page.getByLabel("Domain").fill("e2e-test-co.dev");
  await page.getByLabel("Job title").fill("Senior Account Executive");
  await page.getByLabel("Role family").selectOption("sales");
  await page.getByLabel("Workplace").selectOption("remote");
  await page.getByLabel("Location").fill("Remote (US)");
  await page.getByLabel("Description").fill("We are hiring a senior account executive to sell our developer platform to engineering teams.\n\n- Own the full sales cycle\n- Work with solutions engineers");
}

test("Preview keeps every field, Publish submits them and a failure is visible", async ({ page }) => {
  await signIn(page);
  await fill(page);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("heading", { name: "Preview" })).toBeVisible();

  // Every field, including both selects, survives the post-action form reset.
  await expect(page.getByLabel("Role family")).toHaveValue("sales");
  await expect(page.getByLabel("Workplace")).toHaveValue("remote");
  await expect(page.getByLabel("Job title")).toHaveValue("Senior Account Executive");
  await expect(page.getByLabel("Location")).toHaveValue("Remote (US)");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("E2E Test Co");
  await expect(page.getByLabel("Domain")).toHaveValue("e2e-test-co.dev");

  // The test Turnstile key solves itself; wait for its token.
  await expect(page.locator('form input[name="cf-turnstile-response"]')).not.toHaveValue("", { timeout: 20_000 });

  // Capture the Publish submit and stop it before the server writes anything.
  let body = "";
  await page.route("**/post", async (route) => {
    if (route.request().method() === "POST" && (route.request().postData() ?? "").includes("publish")) {
      body = route.request().postData() ?? "";
      return route.abort();
    }
    return route.continue();
  });
  const sent = page.waitForRequest((r) => r.method() === "POST" && (r.postData() ?? "").includes("publish"));
  await page.getByRole("button", { name: "Publish" }).tap();
  await sent;
  for (const needle of ["sales", "remote", "Senior Account Executive", "cf-turnstile-response"]) expect(body).toContain(needle);
});

test("a validation failure shows a visible error in the viewport", async ({ page }) => {
  await signIn(page);
  await fill(page);
  await page.getByLabel("Job title").fill("x"); // too short
  await page.getByRole("button", { name: "Preview" }).tap();
  const alert = page.getByRole("alert").filter({ hasText: "Title is too short" });
  await expect(alert).toContainText("Title is too short");
  await expect(alert).toBeInViewport();
});
