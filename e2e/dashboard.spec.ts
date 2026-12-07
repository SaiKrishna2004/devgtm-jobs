import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { requireWrites } from "./writes";

/**
 * Post -> preview -> confirm -> dashboard toast; close with confirm -> toast -> Undo; reopen; empty state; field errors.
 * Runs as a throwaway Gmail-style user whose company and role are created for the test and deleted in afterAll
 * (jobs, companies, then the user). A personal-email post is always "in review", so it is never public.
 */
requireWrites(); // creates a throwaway user in the real project: opt-in only
try { process.loadEnvFile(".env.local"); } catch { /* env may already be set (CI) */ }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = Date.now();
const email = `e2e-dash-${stamp}@gmail.com`;
const TITLE = `E2E Senior Account Executive ${stamp}`;
let userId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw new Error("could not create the test user");
  userId = data.user.id;
  // Already welcomed, so signing in goes straight to the page under test (first-time users are sent to /welcome; see account.spec.ts).
  await admin.from("profiles").update({ full_name: "E2E Tester", onboarded_at: new Date().toISOString() }).eq("id", userId);
});
test.afterAll(async () => {
  if (!userId) return;
  await admin.from("jobs").delete().eq("posted_by", userId); // applications cascade
  await admin.from("companies").delete().eq("created_by", userId);
  await admin.auth.admin.deleteUser(userId);
});

async function signIn(page: Page, next: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error("could not make a sign-in link");
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=${next}`);
}

const row = (page: Page) => page.locator("li", { hasText: TITLE });
const menu = (page: Page) => page.getByRole("button", { name: `Actions for ${TITLE}` });

test("empty dashboard explains itself and offers the next step", async ({ page }) => {
  await signIn(page, "/dashboard");
  await expect(page.getByRole("heading", { name: "No roles yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Post your first role" })).toBeVisible();
});

test("post form: required markers, personal-email note, inline error that is focused", async ({ page }) => {
  await signIn(page, "/post");
  await expect(page.getByText("* required")).toBeVisible();
  await expect(page.getByRole("note")).toContainText("personal email");
  await expect(page.getByRole("list", { name: "Progress" })).toBeVisible();
  await page.locator("#title").fill("x");
  await page.getByRole("button", { name: "Preview" }).click();
  // Every required field flags itself, company fields included; focus goes to the first one in page order.
  await expect(page.locator("#name-error")).toBeVisible();
  await expect(page.locator("#domain-error")).toBeVisible();
  await expect(page.locator("#title-error")).toContainText("Title is too short");
  await expect(page.locator("#role_family-error")).toBeVisible();
  await expect(page.locator("#name")).toBeFocused();
});

test("post -> preview -> confirm -> dashboard toast; close with confirm, Undo, reopen", async ({ page }) => {
  await signIn(page, "/post");
  await page.locator("#name").fill(`E2E Co ${stamp}`);
  await page.locator("#domain").fill(`e2e-co-${stamp}.dev`);
  await page.locator("#title").fill(TITLE);
  await page.locator("#role_family").selectOption("sales");
  await page.locator("#workplace").selectOption("remote");
  await page.locator("#location").fill("Remote (US)");
  await page.locator("#description").fill("We are hiring a senior account executive to sell our developer platform to engineering teams.\n\n- Own the full sales cycle\n- Work with solutions engineers");
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("heading", { name: "Preview" })).toBeVisible();
  await expect(page.locator('form input[name="cf-turnstile-response"]')).not.toHaveValue("", { timeout: 20_000 });

  // Publish asks first, names the role and says where it goes; Cancel has focus.
  await page.getByRole("button", { name: "Publish" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`Publish ‘${TITLE}’?`);
  await expect(dialog).toContainText("goes to review");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();

  // Dashboard: toast, param removed, role in review.
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("toast").filter({ hasText: "Sent to review" })).toBeVisible();
  await expect(page).not.toHaveURL(/posted=/);
  await expect(row(page)).toContainText("In review");
  await expect(row(page)).toContainText("0 applicants");

  // Close: Cancel keeps it; confirm closes it with a toast and Undo.
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Close" }).click();
  const close = page.getByRole("alertdialog");
  await expect(close).toContainText(`Close ‘${TITLE}’?`);
  await expect(close).toContainText("You can reopen it");
  await expect(close.getByRole("button", { name: "Cancel" })).toBeFocused();
  await close.getByRole("button", { name: "Cancel" }).click();
  await expect(row(page)).toContainText("In review");

  await menu(page).click();
  await page.getByRole("menuitem", { name: "Close" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Close role" }).click();
  const closed = page.getByTestId("toast").filter({ hasText: "Role closed" });
  await expect(closed).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Closed/ })).toBeVisible();
  await expect(row(page)).toContainText("Closed");

  // Undo reopens it. A never-live role goes back to review, the database decides.
  await closed.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("toast").filter({ hasText: "Role reopened, in review" })).toBeVisible();
  await expect(row(page)).toContainText("In review");

  // Close again, then Reopen from the menu.
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Close" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Close role" }).click();
  await expect(row(page)).toContainText("Closed");
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Reopen" }).click();
  await expect(page.getByTestId("toast").filter({ hasText: "Role reopened" }).last()).toBeVisible();
  await expect(row(page)).toContainText("In review");
  expect((await admin.from("jobs").select("status").eq("posted_by", userId)).data?.[0]?.status).toBe("pending"); // never live
});

test("edit uses the same field rules and confirms with a toast", async ({ page }) => {
  await signIn(page, "/dashboard");
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(page.getByText("* required")).toBeVisible();
  await page.locator("#title").fill("x");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#title-error")).toContainText("Title is too short");
  await expect(page.locator("#title")).toBeFocused();
  await page.locator("#title").fill(TITLE);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("toast").filter({ hasText: "Changes saved" })).toBeVisible();
});

test("applicants page has an empty state", async ({ page }) => {
  await signIn(page, "/dashboard");
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Applicants" }).click();
  await expect(page.getByRole("heading", { name: "No applications yet" })).toBeVisible();
});
