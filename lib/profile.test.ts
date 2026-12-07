import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmsDelete, initials, LINKEDIN_RE, looksLikePdf, profileSchema, resumePathFor } from "./profile";

test("profile: a name is required, everything else is optional", () => {
  assert.equal(profileSchema.safeParse({ full_name: "  " }).success, false);
  const ok = profileSchema.parse({ full_name: " Ada Lovelace ", intent: "", headline: "", country: "", linkedin_url: "" });
  assert.deepEqual(ok, { full_name: "Ada Lovelace", intent: null, headline: null, country: null, linkedin_url: null });
});

test("profile: lengths match the database limits", () => {
  assert.equal(profileSchema.safeParse({ full_name: "x".repeat(121) }).success, false);
  assert.equal(profileSchema.safeParse({ full_name: "x".repeat(120) }).success, true);
  assert.equal(profileSchema.safeParse({ full_name: "A", headline: "x".repeat(101) }).success, false);
  assert.equal(profileSchema.safeParse({ full_name: "A", country: "x".repeat(61) }).success, false);
  assert.equal(profileSchema.safeParse({ full_name: "A", country: "Narnia" }).success, false);
  assert.equal(profileSchema.parse({ full_name: "A", country: " united kingdom " }).country, "United Kingdom");
  assert.equal(profileSchema.safeParse({ full_name: "A", country: "Anywhere" }).success, false);
  assert.equal(profileSchema.safeParse({ full_name: "A", intent: "wizard" }).success, false);
});

test("linkedin: only https://linkedin.com/... or https://www.linkedin.com/...", () => {
  for (const good of ["https://linkedin.com/in/ada", "https://www.linkedin.com/in/ada-l/", "HTTPS://WWW.LINKEDIN.COM/in/x"]) assert.ok(LINKEDIN_RE.test(good), good);
  for (const bad of ["http://linkedin.com/in/x", "https://linkedin.com.evil.com/in/x", "https://evil.com/linkedin.com/in/x", "javascript:alert(1)",
    "https://linkedin.com/in/a b", "https://notlinkedin.com/in/x", "https://linkedin.com", "https://www.linkedin.com.evil.io/", "linkedin.com/in/x", "//linkedin.com/in/x"]) {
    assert.equal(LINKEDIN_RE.test(bad), false, bad);
    assert.equal(profileSchema.safeParse({ full_name: "A", linkedin_url: bad }).success, false, bad);
  }
  assert.equal(profileSchema.safeParse({ full_name: "A", linkedin_url: "https://linkedin.com/in/" + "a".repeat(300) }).success, false);
});

test("initials never come back empty", () => {
  assert.equal(initials("Ada Lovelace", "a@x.com"), "AL");
  assert.equal(initials("Ada Byron Lovelace", null), "AL");
  assert.equal(initials("ada", null), "AD");
  assert.equal(initials("", "zed@x.com"), "Z");
  assert.equal(initials(null, null), "?");
});

test("delete confirmation: the exact phrase, nothing looser", () => {
  assert.ok(confirmsDelete("delete my account"));
  assert.ok(confirmsDelete("  Delete My Account "));
  for (const bad of ["", "delete", "delete my", "delete my account please", "delete  my account", "yes", null, undefined, 1, ["delete my account"]]) assert.equal(confirmsDelete(bad), false, String(bad));
});

test("the default resume path is always inside the user's own folder", () => {
  assert.equal(resumePathFor("c1c1c1c1-0000-0000-0000-000000000001"), "c1c1c1c1-0000-0000-0000-000000000001/resume.pdf");
});

test("a PDF is recognised by its bytes", () => {
  assert.ok(looksLikePdf(new TextEncoder().encode("%PDF-1.7\n...")));
  assert.equal(looksLikePdf(new TextEncoder().encode("<html>%PDF-</html>")), false);
  assert.equal(looksLikePdf(new Uint8Array()), false);
});

import { safeNext } from "./form-state";
test("safeNext refuses tab, newline, encoded and backslash redirects", () => {
  for (const bad of ["/\t/evil.com", "/%09/evil.com", "/\n/x", "/%5c/x", "//evil.com", "/\\evil.com", "https://evil.com", "/ x"]) assert.equal(safeNext(bad, "/"), "/", bad);
  assert.equal(safeNext("/account?tab=x", "/"), "/account?tab=x");
  assert.equal(safeNext("/jobs/abc", "/"), "/jobs/abc");
});
