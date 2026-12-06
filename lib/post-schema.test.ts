import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FREE_MAIL, domainCandidates, isFreeMailDomain } from "./post-schema";

// The database list (migration 0006) and the app list must never drift apart.
test("FREE_MAIL equals public.is_free_email_domain() in migration 0006", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0006_freemail.sql", import.meta.url), "utf8");
  const body = sql.slice(sql.indexOf("array["), sql.indexOf("]);"));
  const db = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(db.length > 20);
  assert.deepEqual([...db].sort(), [...FREE_MAIL].sort());
});

test("free-mail domains never become ownership candidates", () => {
  assert.deepEqual(domainCandidates("gmail.com"), []);
  assert.deepEqual(domainCandidates("eu.supabase.com"), ["eu.supabase.com", "supabase.com"]);
  assert.ok(isFreeMailDomain("Gmail.com") && isFreeMailDomain("rediffmail.com") && !isFreeMailDomain("supabase.com"));
});
