import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_MS, PayBudget, boardHash, jobHash, jittered, logoDue, mapPool, payPlan } from "./ingest-plan";
import type { RawJob } from "./ats/types";

const job = (id: string, over: Partial<RawJob> = {}): RawJob => ({ external_id: id, title: "Account Executive", location: "Remote", workplace_hint: null, posted_at: "2026-12-01", description_html: "<p>x</p>", apply_url: "https://x.dev/j", salary: null, ...over });
const co = { domain: "x.dev", ats: "greenhouse", ats_slug: "x" };

test("a board hash ignores the order the ATS lists jobs in, and changes with any content change", () => {
  const a = [job("1"), job("2")];
  assert.equal(boardHash(co, a), boardHash(co, [...a].reverse()));
  assert.notEqual(boardHash(co, a), boardHash(co, [job("1"), job("2", { title: "Senior Account Executive" })]));
  assert.notEqual(boardHash(co, a), boardHash(co, [job("1"), job("2", { description_html: "<p>y</p>" })]));
  assert.notEqual(boardHash(co, a), boardHash(co, [job("1"), job("2"), job("3")]));
  assert.notEqual(boardHash(co, a), boardHash(co, [job("1")]));
  assert.notEqual(boardHash(co, a), boardHash({ ...co, domain: "y.dev" }, a));
  assert.equal(jobHash(job("1")), jobHash(job("1", { posted_at: "2026-12-09" })), "posted_at does not change what we store");
});

test("payPlan: new, changed or forced jobs are always looked up", () => {
  const base = { hasPay: true, payCheckedAt: new Date().toISOString(), now: Date.now() };
  assert.equal(payPlan({ ...base, isNew: true, hashChanged: false, force: false }), "lookup-new");
  assert.equal(payPlan({ ...base, isNew: false, hashChanged: true, force: false }), "lookup-new");
  assert.equal(payPlan({ ...base, isNew: false, hashChanged: false, force: true }), "lookup-new");
});

test("payPlan: recheck only after 7 days; grandfather a stored figure; keep otherwise", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  const ago = (d: number) => new Date(now - d * DAY_MS).toISOString();
  const s = { isNew: false, hashChanged: false, force: false, now };
  assert.equal(payPlan({ ...s, hasPay: false, payCheckedAt: ago(2) }), "keep");
  assert.equal(payPlan({ ...s, hasPay: true, payCheckedAt: ago(6.9) }), "keep");
  assert.equal(payPlan({ ...s, hasPay: false, payCheckedAt: ago(7) }), "lookup-recheck");
  assert.equal(payPlan({ ...s, hasPay: true, payCheckedAt: ago(30) }), "lookup-recheck");
  assert.equal(payPlan({ ...s, hasPay: false, payCheckedAt: null }), "lookup-recheck");
  assert.equal(payPlan({ ...s, hasPay: true, payCheckedAt: null }), "stamp-only");
});

test("PayBudget: rechecks stop at 150, new jobs continue to 400, then everything stops", () => {
  const b = new PayBudget();
  let rechecks = 0;
  while (b.take("lookup-recheck")) rechecks++;
  assert.equal(rechecks, 150);
  assert.equal(b.take("lookup-new"), true);
  let news = 1;
  while (b.take("lookup-new")) news++;
  assert.equal(news, 250);
  assert.equal(b.lookups, 400);
});

test("jittered dates land 0-3 days back", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(jittered(now, () => 0), new Date(now).toISOString());
  const j = Date.parse(jittered(now, () => 0.999));
  assert.ok(now - j < 3 * DAY_MS && now - j > 2.9 * DAY_MS);
});

test("logoDue: missing, never checked, or 7+ days old", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  const ago = (d: number) => new Date(now - d * DAY_MS).toISOString();
  assert.equal(logoDue({ logo_url: null, logo_checked_at: ago(1) }, now), true);
  assert.equal(logoDue({ logo_url: "u", logo_checked_at: null }, now), true);
  assert.equal(logoDue({ logo_url: "u", logo_checked_at: ago(6) }, now), false);
  assert.equal(logoDue({ logo_url: "u", logo_checked_at: ago(7) }, now), true);
});

test("mapPool runs everything, in order of start, with at most `limit` at once", async () => {
  let active = 0, max = 0;
  const started: number[] = [];
  await mapPool(Array.from({ length: 20 }, (_, i) => i), 6, async (i) => {
    started.push(i); active++; max = Math.max(max, active);
    await new Promise((r) => setTimeout(r, 3));
    active--;
  });
  assert.equal(started.length, 20);
  assert.deepEqual(started.slice(0, 6), [0, 1, 2, 3, 4, 5]);
  assert.equal(max, 6);
});
