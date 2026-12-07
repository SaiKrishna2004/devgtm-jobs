import { test } from "node:test";
import assert from "node:assert/strict";
import { composeReason, pageOf, slaState, REJECT_REASONS, REASON_MAX } from "./admin-review";

test("composeReason joins a canned reason and free text, either alone is fine, neither is null", () => {
  assert.equal(composeReason("Not a GTM role", "  this is   a support position "), "Not a GTM role: this is a support position");
  assert.equal(composeReason("Duplicate", ""), "Duplicate");
  assert.equal(composeReason(null, "Salary band is missing"), "Salary band is missing");
  assert.equal(composeReason(null, "   "), null);
  assert.equal(composeReason(undefined, undefined), null);
});
test("composeReason ignores a canned reason that is not on the list and refuses over-long text", () => {
  assert.equal(composeReason("Because I said so", ""), null);
  assert.equal(composeReason("Because I said so", "real text"), "real text");
  assert.equal(composeReason(null, "x".repeat(REASON_MAX)), "x".repeat(REASON_MAX));
  assert.equal(composeReason(null, "x".repeat(REASON_MAX + 1)), null);
  assert.equal(composeReason("Not a GTM role", "x".repeat(REASON_MAX)), null, "canned prefix counts toward the limit");
  assert.equal(REJECT_REASONS.length, 5);
});
test("slaState: ok under 12 h, due to 24 h, overdue after (red)", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
  assert.equal(slaState(ago(1), now), "ok");
  assert.equal(slaState(ago(12), now), "ok");
  assert.equal(slaState(ago(13), now), "due");
  assert.equal(slaState(ago(24), now), "due");
  assert.equal(slaState(ago(24.1), now), "overdue");
  assert.equal(slaState(null, now), "ok");
  assert.equal(slaState("not a date", now), "ok");
});
test("pageOf accepts only positive whole numbers", () => {
  assert.equal(pageOf("3"), 3);
  for (const bad of [undefined, "", "0", "-2", "1.5", "abc", "99999999"]) assert.equal(pageOf(bad), 1, String(bad));
});
