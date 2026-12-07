import assert from "node:assert/strict";
import { test } from "node:test";
import { cityKey, collapseNearDuplicates, nearDuplicateGroups } from "./near-duplicates";

const row = (id: string, title: string, location: string | null, posted_at: string, workplace: string, company_id = "teleport") => ({
  id, company_id, title, location, posted_at, dedupe_key: `${company_id}:${title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}:${workplace}`,
});

// The real Teleport pair (Ashby, 7 Dec 2026): same title, same city, Remote 24 Nov and Hybrid 4 Dec.
const remote = row("8adab4ab", "Enterprise Account Executive - NYC", "New York City, NY", "2026-11-24T19:23:54.127+00:00", "remote");
const hybrid = row("658811ac", "Enterprise Account Executive - NYC", "New York City, NY", "2026-12-04T20:24:59.105+00:00", "hybrid");

test("Teleport: the Remote and Hybrid NYC postings are one near-duplicate group, newest first", () => {
  const g = nearDuplicateGroups([remote, hybrid]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].map((r) => r.id), ["658811ac", "8adab4ab"]);
});
test("collapse gives both rows the newest row's key, so the feed shows one card", () => {
  const out = collapseNearDuplicates([remote, hybrid]);
  assert.equal(new Set(out.map((r) => r.dedupe_key)).size, 1);
  assert.equal(out[0].dedupe_key, hybrid.dedupe_key);
});
test("the same title in different cities is NOT merged", () => {
  const sf = row("a", "Enterprise Account Executive", "San Francisco, CA", "2026-12-01T00:00:00Z", "hybrid");
  const ny = row("b", "Enterprise Account Executive", "New York, NY", "2026-12-02T00:00:00Z", "onsite");
  assert.equal(nearDuplicateGroups([sf, ny]).length, 0);
});
test("different companies are never merged", () => {
  assert.equal(nearDuplicateGroups([remote, { ...hybrid, company_id: "other", dedupe_key: "other:x:hybrid" }]).length, 0);
});
test("a role with no location is never merged (we are not sure it is the same job)", () => {
  assert.equal(nearDuplicateGroups([row("a", "SDR", null, "2026-12-01T00:00:00Z", "remote"), row("b", "SDR", null, "2026-12-02T00:00:00Z", "hybrid")]).length, 0);
});
test("rows that already share a dedupe_key are one card already, not a duplicate to fix", () => {
  const a = row("a", "SDR", "London", "2026-12-01T00:00:00Z", "remote");
  const b = row("b", "SDR", "London", "2026-12-02T00:00:00Z", "remote");
  assert.equal(nearDuplicateGroups([a, b]).length, 0);
});
test("city names are compared without remote/hybrid words, accents or aliases", () => {
  assert.equal(cityKey("New York City, NY"), "new york");
  assert.equal(cityKey("New York, United States"), "new york");
  assert.equal(cityKey("NYC"), "new york");
  assert.equal(cityKey("London (Remote)"), "london");
  assert.equal(cityKey("São Paulo, Brazil"), "sao paulo");
});
