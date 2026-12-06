import { expect, test } from "@playwright/test";

/**
 * Login "Check your email" state. The real send needs Supabase's own captcha check and would email someone, so the
 * Server Action's answer is swapped for a success answer here. Everything the user sees after that is real UI.
 */
test("check-email state names the address, has a 60 s resend timer, spam hint and a way back", async ({ page }) => {
  await page.route("**/login*", async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !req.headers()["next-action"]) return route.continue();
    const real = await route.fetch(); // a genuine Flight response (the email below fails zod, so nothing is sent)
    const body = (await real.text()).replace(/\{"error":.*\}/, JSON.stringify({ ok: true, message: "Check your inbox.", fields: { email: "jane@acme.dev" }, n: 1 }));
    return route.fulfill({ response: real, body });
  });

  await page.goto("/login");
  await page.locator("#email").fill("not-an-email");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();

  const panel = page.getByTestId("check-email");
  await expect(panel).toContainText("Check your email");
  await expect(panel).toContainText("jane@acme.dev");
  await expect(panel).toContainText("Check your spam folder if it doesn't arrive in a minute");
  await expect(page.getByTestId("toast").filter({ hasText: "Link sent to jane@acme.dev" })).toBeVisible();
  const resend = panel.getByRole("button", { name: /^Resend link in \d+s$/ });
  await expect(resend).toBeDisabled();
  const first = Number((await resend.innerText()).replace(/\D/g, ""));
  expect(first).toBeLessThanOrEqual(60);
  expect(first).toBeGreaterThan(50);

  // A different email returns to the form with an empty field.
  await panel.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.locator("#email")).toHaveValue("");
});

test("an invalid email shows an inline error under the field and focuses it", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("Email *")).toBeVisible();
  await page.locator("#email").fill("nope");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.locator("#email-error")).toContainText("valid email");
  await expect(page.locator("#email")).toBeFocused();
});
