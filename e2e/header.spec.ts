import { expect, test, type Page } from "@playwright/test";

// Read-only. The signed-in states use a FAKE browser session plus stubbed profile/count responses, so no real account
// or write is involved; the server never trusts any of it (it only drives what the header shows).
try { process.loadEnvFile(".env.local"); } catch {}
const REF = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://x.supabase.co").hostname.split(".")[0];

async function fakeSession(page: Page, role: "user" | "admin") {
  const user = { id: "00000000-0000-0000-0000-000000000001", aud: "authenticated", role: "authenticated", email: "x@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  await page.context().addCookies([{ name: `sb-${REF}-auth-token`, value, url: "http://localhost:3100" }]);
  await page.route(/\/rest\/v1\/profiles/, (r) => r.fulfill({ json: [{ role, full_name: "Ada Lovelace", intent: "both" }], headers: { "content-type": "application/json" } }));
  await page.route(/\/rest\/v1\/rpc\/admin_pending_count/, (r) => r.fulfill({ json: 3 }));
}

for (const w of [360, 390]) {
  for (const state of ["signed out", "signed in", "admin"] as const) {
    test(`header at ${w}px, ${state}: one line, nothing touches, nothing overflows`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 800 });
      if (state !== "signed out") await fakeSession(page, state === "admin" ? "admin" : "user");
      await page.goto("/");
      if (state !== "signed out") await expect(page.getByRole("button", { name: /^Account menu for Ada Lovelace/ })).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: "Post" })).toBeVisible();

      const header = page.locator("header").first();
      expect((await header.boundingBox())!.height).toBeLessThan(64); // one line
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      // Every adjacent pair of header items (brand block, then nav items) keeps a visible gap.
      const boxes = await header.locator("a:visible, button:visible").evaluateAll((els) =>
        els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, b: r.bottom, t0: r.top, t: e.getAttribute("href") ?? e.getAttribute("aria-label") ?? "button" }; }).sort((a, b) => a.l - b.l));
      const reo = boxes.find((b) => b.t.includes("reo.dev"))!;
      expect(reo.b - reo.t0, "Reo link tap target height").toBeGreaterThanOrEqual(44);
      const post = boxes.find((b) => b.t === "/post")!;
      expect(post.l - reo.r, "gap between the Reo mark and Post").toBeGreaterThanOrEqual(8);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].l, `${boxes[i - 1].t} overlaps ${boxes[i].t}`).toBeGreaterThanOrEqual(boxes[i - 1].r - 1);

      if (state !== "signed out") {
        await page.getByRole("button", { name: /^Account menu for Ada Lovelace/ }).click();
        await expect(page.getByTestId("account-identity")).toContainText("Ada Lovelace");
        await expect(page.getByTestId("account-identity")).toContainText("x@example.com");
        for (const item of ["Dashboard", "My jobs", "Saved searches", "Account", "Sign out"]) await expect(page.getByRole("menuitem", { name: item })).toBeVisible();
        for (const item of ["My jobs", "Sign out"]) expect((await page.getByRole("menuitem", { name: item }).boundingBox())!.height, `${item} tap target`).toBeGreaterThanOrEqual(43.5);
        if (state === "admin") await expect(page.getByRole("menuitem", { name: "Admin (3)" })).toBeVisible();
        else await expect(page.getByRole("menuitem", { name: /^Admin/ })).toHaveCount(0);
      } else {
        await expect(page.getByRole("link", { name: "My jobs" })).toHaveCount(0);
        await expect(nav.getByRole("link", { name: "Sign in" })).toBeVisible();
        await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: /^Admin/ })).toHaveCount(0);
      }
    });
  }
}

// F2: every signed-in page shows who you are and offers Sign out in one tap, at every width. Fake session, read-only.
for (const w of [360, 390, 1280]) {
  test(`account menu at ${w}px: identity, Sign out, and the same menu on the account-related pages`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 800 });
    await fakeSession(page, "user");
    for (const path of ["/", "/about", "/privacy"]) {
      await page.goto(path);
      const btn = page.getByRole("button", { name: /^Account menu for Ada Lovelace/ });
      await expect(btn).toBeVisible();
      const box = (await btn.boundingBox())!;
      expect(box.width, "avatar tap width").toBeGreaterThanOrEqual(44);
      expect(box.height, "avatar tap height").toBeGreaterThanOrEqual(44);
    }
    // The trigger reads as a menu: avatar + chevron everywhere, and the first name beside them from sm up.
    const trigger = page.getByTestId("account-menu");
    await expect(trigger.locator("svg")).toBeVisible();
    if (w >= 640) await expect(trigger).toContainText("Ada"); else await expect(trigger.getByText("Ada", { exact: true })).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    await trigger.click();
    await expect(page.getByTestId("account-identity")).toContainText("Ada Lovelace");
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    // Sign out is the last item.
    const items = await page.getByRole("menuitem").allInnerTexts();
    expect(items[items.length - 1].trim()).toBe("Sign out");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("signed out: the header says Sign in / Sign up on a wide screen and Sign in on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Sign in / Sign up" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
});

test("/account and /welcome send a signed-out visitor to sign in and keep the way back", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)account/);
  await expect(page.getByRole("heading", { name: "Sign in or sign up" })).toBeVisible();
  await expect(page.getByText("New here? The same link creates your account.")).toBeVisible();
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/login\?next=/);
});
